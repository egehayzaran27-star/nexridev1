/**
 * Aşama 3.1 — Sürücü onboarding (başvuru, belge upload, admin onay/red)
 * + dispatch'in approved-only filtresi.
 */
const fs = require('fs');
const path = require('path');
const { Driver, User } = require('../src/models');
const DriverRepository = require('../src/repositories/driver.repository');
const driverDocs = require('../src/services/driverDocument.service');

describe('Aşama 3.1 — Sürücü onboarding', () => {
    let applicantUser;
    let adminUser;

    const APP_PAYLOAD = {
        name: 'Aday Sürücü',
        carModel: 'Renault Clio',
        plate: () => `ON-${Date.now().toString().slice(-6)}`,
        licenseNo: 'B1234567',
        licenseExpiry: new Date(Date.now() + 365 * 24 * 3600 * 1000),
        licenseClass: 'B',
        vehicleYear: 2020,
        vehicleColor: 'Beyaz',
    };

    const randTc = () => String(Math.floor(10000000000 + Math.random() * 90000000000));
    const randEmail = (prefix) =>
        `onboarding-test-${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@x.com`;

    beforeEach(async () => {
        await Driver.deleteMany({});
        await User.deleteMany({ email: /onboarding-test/ });

        applicantUser = await User.create({
            firstName: 'Aday', lastName: 'On',
            email: randEmail('app'), password: 'pw', tcNo: randTc(), role: 'user',
        });
        adminUser = await User.create({
            firstName: 'Admin', lastName: 'On',
            email: randEmail('admin'), password: 'pw', tcNo: randTc(), role: 'admin',
        });
    });

    afterAll(() => {
        // Test artefaktlarını temizle
        try {
            const uploadRoot = driverDocs.ROOT;
            if (fs.existsSync(uploadRoot)) {
                fs.rmSync(uploadRoot, { recursive: true, force: true });
            }
        } catch { /* ignore */ }
    });

    test('Başvuru oluşturulur, durum pending, isAvailable=false', async () => {
        const r = await DriverRepository.submitApplication({
            userId: applicantUser.seqId,
            ...APP_PAYLOAD,
            plate: APP_PAYLOAD.plate(),
        });
        expect(r.success).toBe(true);
        expect(r.code).toBe('SUBMITTED');

        const drv = await Driver.findOne({ user: applicantUser._id }).lean();
        expect(drv.approvalStatus).toBe('pending');
        expect(drv.isAvailable).toBe(false);
        expect(drv.licenseNo).toBe('B1234567');
    });

    test('Pending başvuru tekrar gönderilirse ALREADY_PENDING', async () => {
        await DriverRepository.submitApplication({
            userId: applicantUser.seqId, ...APP_PAYLOAD, plate: APP_PAYLOAD.plate(),
        });
        const r = await DriverRepository.submitApplication({
            userId: applicantUser.seqId, ...APP_PAYLOAD, plate: APP_PAYLOAD.plate(),
        });
        expect(r.success).toBe(false);
        expect(r.code).toBe('ALREADY_PENDING');
    });

    test('Onaylı sürücü tekrar başvuramaz: ALREADY_APPROVED', async () => {
        const submit = await DriverRepository.submitApplication({
            userId: applicantUser.seqId, ...APP_PAYLOAD, plate: APP_PAYLOAD.plate(),
        });
        await DriverRepository.approveDriver(submit.id, adminUser._id);
        const r = await DriverRepository.submitApplication({
            userId: applicantUser.seqId, ...APP_PAYLOAD, plate: APP_PAYLOAD.plate(),
        });
        expect(r.code).toBe('ALREADY_APPROVED');
    });

    test('Reddedilen sürücü yeniden başvurabilir', async () => {
        const submit = await DriverRepository.submitApplication({
            userId: applicantUser.seqId, ...APP_PAYLOAD, plate: APP_PAYLOAD.plate(),
        });
        await DriverRepository.rejectDriver(submit.id, 'Belge eksik', adminUser._id);
        const r = await DriverRepository.submitApplication({
            userId: applicantUser.seqId, ...APP_PAYLOAD, plate: APP_PAYLOAD.plate(),
        });
        expect(r.success).toBe(true);
        expect(r.code).toBe('RESUBMITTED');
        const drv = await Driver.findOne({ user: applicantUser._id }).lean();
        expect(drv.approvalStatus).toBe('pending');
        expect(drv.rejectionReason).toBeNull();
    });

    test('Belge yükleme: base64 → dosya + URL', async () => {
        await DriverRepository.submitApplication({
            userId: applicantUser.seqId, ...APP_PAYLOAD, plate: APP_PAYLOAD.plate(),
        });
        // 1x1 PNG (base64)
        const tinyPng =
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Zn3pqkAAAAASUVORK5CYII=';
        const saved = driverDocs.saveBase64Document({
            userSeqId: applicantUser.seqId,
            type: 'license',
            contentBase64: tinyPng,
            mimeType: 'image/png',
        });
        expect(saved.error).toBeUndefined();
        expect(saved.url).toBe(`/uploads/drivers/${applicantUser.seqId}/license.png`);
        expect(fs.existsSync(path.join(process.cwd(), saved.url.slice(1)))).toBe(true);

        const r = await DriverRepository.setDocumentUrl(applicantUser.seqId, 'license', saved.url);
        expect(r.success).toBe(true);
        const drv = await Driver.findOne({ user: applicantUser._id }).lean();
        expect(drv.documents.license).toBe(saved.url);
    });

    test('Geçersiz mime → UNSUPPORTED_MIME', () => {
        const saved = driverDocs.saveBase64Document({
            userSeqId: applicantUser.seqId, type: 'license',
            contentBase64: 'AAA', mimeType: 'application/pdf',
        });
        expect(saved.error).toBe('UNSUPPORTED_MIME');
    });

    test('listPendingApplications yalnız pending olanları döner', async () => {
        const submit = await DriverRepository.submitApplication({
            userId: applicantUser.seqId, ...APP_PAYLOAD, plate: APP_PAYLOAD.plate(),
        });
        const pending = await DriverRepository.listPendingApplications();
        expect(pending.find((p) => p.id === submit.id)).toBeDefined();

        // Default 'approved' kayıtları (eski flow) listede çıkmamalı
        const otherUser = await User.create({
            firstName: 'Eski', lastName: 'Drv',
            email: randEmail('eski'),
            password: 'pw', tcNo: randTc(), role: 'driver',
        });
        await Driver.create({
            user: otherUser._id, name: 'Eski', carModel: 'X',
            plate: `OLD-${Date.now()}`, isAvailable: true,
        });
        const pending2 = await DriverRepository.listPendingApplications();
        expect(pending2.every((p) => p.id !== otherUser.seqId)).toBe(true);
    });

    test('Onaylama: approvalStatus=approved, isAvailable=true, role=driver', async () => {
        const submit = await DriverRepository.submitApplication({
            userId: applicantUser.seqId, ...APP_PAYLOAD, plate: APP_PAYLOAD.plate(),
        });
        const r = await DriverRepository.approveDriver(submit.id, adminUser._id);
        expect(r.success).toBe(true);

        const drv = await Driver.findOne({ user: applicantUser._id }).lean();
        expect(drv.approvalStatus).toBe('approved');
        expect(drv.isAvailable).toBe(true);
        expect(drv.approvedAt).toBeInstanceOf(Date);

        const updatedUser = await User.findById(applicantUser._id).lean();
        expect(updatedUser.role).toBe('driver');
    });

    test('Reddetme: approvalStatus=rejected + reason kaydı', async () => {
        const submit = await DriverRepository.submitApplication({
            userId: applicantUser.seqId, ...APP_PAYLOAD, plate: APP_PAYLOAD.plate(),
        });
        const r = await DriverRepository.rejectDriver(submit.id, 'Fotoğraf bulanık', adminUser._id);
        expect(r.success).toBe(true);

        const drv = await Driver.findOne({ user: applicantUser._id }).lean();
        expect(drv.approvalStatus).toBe('rejected');
        expect(drv.rejectionReason).toBe('Fotoğraf bulanık');
        expect(drv.isAvailable).toBe(false);
    });

    test('findNearby yalnız approved sürücüleri döndürür', async () => {
        // Pending sürücü
        await DriverRepository.submitApplication({
            userId: applicantUser.seqId, ...APP_PAYLOAD, plate: APP_PAYLOAD.plate(),
        });
        await Driver.updateOne(
            { user: applicantUser._id },
            { lat: 39.92, lng: 32.85, location: { type: 'Point', coordinates: [32.85, 39.92] }, isAvailable: true }
        );
        const pendingDriver = await Driver.findOne({ user: applicantUser._id }).select('seqId').lean();

        // Onaylı sürücü
        const otherUser = await User.create({
            firstName: 'OK', lastName: 'Drv',
            email: randEmail('ok'),
            password: 'pw', tcNo: randTc(), role: 'driver',
        });
        const approvedDriver = await Driver.create({
            user: otherUser._id, name: 'OK', carModel: 'X',
            plate: `OK-${Date.now()}`, isAvailable: true,
            approvalStatus: 'approved',
            lat: 39.92, lng: 32.85,
            location: { type: 'Point', coordinates: [32.85, 39.92] },
        });

        const near = await DriverRepository.findNearby(39.92, 32.85, 10);
        const ids = near.map((d) => d.id);
        expect(ids).toContain(approvedDriver.seqId);
        expect(ids).not.toContain(pendingDriver.seqId);
    });
});
