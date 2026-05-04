import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, TextInput, Alert, ScrollView,
  ActivityIndicator, Image, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import apiClient from '../api/client';
import { useStore } from '../store/useStore';
import { useNavigation } from '@react-navigation/native';

// expo-image-picker'ı opsiyonel yükle — kurulu değilse uyarı veririz, form çalışmaya devam eder.
let ImagePicker = null;
try {
  // eslint-disable-next-line global-require
  ImagePicker = require('expo-image-picker');
} catch {
  ImagePicker = null;
}

const DOC_LABELS = {
  license:      { title: 'Ehliyet Fotoğrafı', icon: 'card-outline' },
  registration: { title: 'Araç Ruhsatı',       icon: 'document-text-outline' },
  selfie:       { title: 'Selfie (Yüz Doğrulama)', icon: 'person-circle-outline' },
};

export default function DriverApplicationScreen() {
  const navigation = useNavigation();
  const user = useStore((s) => s.user);

  const [name, setName] = useState(user ? `${user.firstName} ${user.lastName}`.trim() : '');
  const [carModel, setCarModel] = useState('');
  const [plate, setPlate] = useState('');
  const [licenseNo, setLicenseNo] = useState('');
  const [licenseExpiry, setLicenseExpiry] = useState(''); // YYYY-MM-DD
  const [licenseClass, setLicenseClass] = useState('B');
  const [vehicleYear, setVehicleYear] = useState('');
  const [vehicleColor, setVehicleColor] = useState('');

  const [docs, setDocs] = useState({ license: null, registration: null, selfie: null });
  const [docUrls, setDocUrls] = useState({ license: null, registration: null, selfie: null });
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(null);

  const [status, setStatus] = useState(null);
  const [rejectionReason, setRejectionReason] = useState(null);

  const refreshStatus = useCallback(async () => {
    try {
      const res = await apiClient.get('/drivers/me');
      if (res.data) {
        setStatus(res.data.approvalStatus);
        setRejectionReason(res.data.rejectionReason);
        setDocUrls({
          license: res.data.documents?.license || null,
          registration: res.data.documents?.registration || null,
          selfie: res.data.documents?.selfie || null,
        });
        if (res.data.licenseNo) setLicenseNo(res.data.licenseNo);
        if (res.data.licenseExpiry) setLicenseExpiry(String(res.data.licenseExpiry).slice(0, 10));
        if (res.data.licenseClass) setLicenseClass(res.data.licenseClass);
        if (res.data.vehicleYear) setVehicleYear(String(res.data.vehicleYear));
        if (res.data.vehicleColor) setVehicleColor(res.data.vehicleColor);
        if (res.data.carModel) setCarModel(res.data.carModel);
        if (res.data.plate) setPlate(res.data.plate);
      }
    } catch (e) {
      // 404 sürücü kaydı yok — başvuru henüz gönderilmedi
    }
  }, []);

  useEffect(() => { refreshStatus(); }, [refreshStatus]);

  const pickAndUpload = async (type) => {
    if (!ImagePicker) {
      return Alert.alert(
        'Eksik Bağımlılık',
        'Fotoğraf seçici için terminalde `cd mobile && npx expo install expo-image-picker` çalıştırın.'
      );
    }
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (perm.status !== 'granted') {
        return Alert.alert('İzin Gerekli', 'Galeri erişimi reddedildi.');
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions?.Images || 'Images',
        quality: 0.7,
        base64: true,
        allowsEditing: true,
        aspect: [4, 3],
      });
      if (result.canceled) return;
      const asset = result.assets?.[0];
      if (!asset?.base64) return Alert.alert('Hata', 'Fotoğraf okunamadı.');

      setDocs((d) => ({ ...d, [type]: `data:${asset.mimeType || 'image/jpeg'};base64,${asset.base64}` }));
      setUploading(type);
      try {
        const res = await apiClient.post(`/drivers/documents/${type}`, {
          contentBase64: asset.base64,
          mimeType: asset.mimeType || 'image/jpeg',
        });
        setDocUrls((u) => ({ ...u, [type]: res.data.url }));
      } catch (e) {
        Alert.alert('Yükleme Hatası', e.response?.data?.error || 'Belge yüklenemedi.');
      } finally {
        setUploading(null);
      }
    } catch (e) {
      Alert.alert('Hata', e.message);
    }
  };

  const submit = async () => {
    if (!name || !carModel || !plate || !licenseNo || !licenseExpiry || !vehicleYear || !vehicleColor) {
      return Alert.alert('Eksik Bilgi', 'Lütfen tüm alanları doldurun.');
    }
    setSubmitting(true);
    try {
      await apiClient.post('/drivers/apply', {
        name, carModel, plate,
        licenseNo, licenseExpiry, licenseClass,
        vehicleYear: Number(vehicleYear),
        vehicleColor,
      });
      Alert.alert('Başvuru Alındı', 'Başvurunuz incelemeye gönderildi. Onay sonrası bilgilendirileceksiniz.');
      await refreshStatus();
    } catch (e) {
      const code = e.response?.data?.code;
      const msg = e.response?.data?.error || (code === 'ALREADY_PENDING' ? 'Zaten incelemede.' : 'Başvuru kaydedilemedi.');
      Alert.alert('Hata', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const isDisabled = status === 'pending' || status === 'approved';

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 20, paddingBottom: 60 }}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={26} color="#000" />
        </TouchableOpacity>
        <Text style={styles.title}>Sürücü Başvurusu</Text>
        <View style={{ width: 26 }} />
      </View>

      {status && (
        <View style={[styles.badge, status === 'approved' && styles.badgeOk, status === 'rejected' && styles.badgeBad, status === 'pending' && styles.badgePending]}>
          <Text style={styles.badgeText}>
            Durum: {status === 'pending' ? 'İnceleniyor' : status === 'approved' ? 'Onaylandı' : status === 'rejected' ? 'Reddedildi' : status}
          </Text>
          {status === 'rejected' && rejectionReason && (
            <Text style={styles.badgeReason}>Sebep: {rejectionReason}</Text>
          )}
        </View>
      )}

      <Text style={styles.section}>Kişisel Bilgiler</Text>
      <Field label="Ad Soyad" value={name} onChangeText={setName} editable={!isDisabled} />

      <Text style={styles.section}>Araç</Text>
      <Field label="Marka / Model" value={carModel} onChangeText={setCarModel} editable={!isDisabled} placeholder="Renault Clio" />
      <Field label="Plaka" value={plate} onChangeText={setPlate} editable={!isDisabled} autoCapitalize="characters" />
      <Field label="Yıl" value={vehicleYear} onChangeText={setVehicleYear} editable={!isDisabled} keyboardType="numeric" placeholder="2020" />
      <Field label="Renk" value={vehicleColor} onChangeText={setVehicleColor} editable={!isDisabled} placeholder="Beyaz" />

      <Text style={styles.section}>Ehliyet</Text>
      <Field label="Ehliyet No" value={licenseNo} onChangeText={setLicenseNo} editable={!isDisabled} />
      <Field label="Geçerlilik (YYYY-MM-DD)" value={licenseExpiry} onChangeText={setLicenseExpiry} editable={!isDisabled} placeholder="2030-01-01" />
      <Field label="Sınıf" value={licenseClass} onChangeText={setLicenseClass} editable={!isDisabled} />

      <Text style={styles.section}>Belgeler</Text>
      {Object.entries(DOC_LABELS).map(([key, meta]) => (
        <DocumentSlot
          key={key}
          type={key}
          meta={meta}
          previewBase64={docs[key]}
          uploadedUrl={docUrls[key]}
          uploading={uploading === key}
          onPick={() => pickAndUpload(key)}
          disabled={status === 'approved'}
        />
      ))}

      <TouchableOpacity
        style={[styles.submit, (isDisabled || submitting) && styles.disabled]}
        onPress={submit}
        disabled={isDisabled || submitting}
      >
        {submitting ? (
          <ActivityIndicator color="#000" />
        ) : (
          <Text style={styles.submitText}>
            {status === 'rejected' ? 'Tekrar Başvur' : status === 'approved' ? 'Onaylandı' : 'Başvuruyu Gönder'}
          </Text>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

function Field({ label, ...props }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} placeholderTextColor="#aaa" {...props} />
    </View>
  );
}

function DocumentSlot({ type, meta, previewBase64, uploadedUrl, uploading, onPick, disabled }) {
  const hasImage = !!(previewBase64 || uploadedUrl);
  return (
    <TouchableOpacity onPress={onPick} disabled={disabled || uploading} style={styles.docSlot}>
      <Ionicons name={meta.icon} size={28} color="#f59e0b" />
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={styles.docTitle}>{meta.title}</Text>
        <Text style={styles.docHint}>
          {uploading ? 'Yükleniyor…' : hasImage ? 'Yüklendi (yenile için dokun)' : 'Galeriden seç'}
        </Text>
      </View>
      {previewBase64 ? (
        <Image source={{ uri: previewBase64 }} style={styles.docPreview} />
      ) : uploadedUrl ? (
        <View style={[styles.docPreview, styles.docCheck]}>
          <Ionicons name="checkmark" size={24} color="#fff" />
        </View>
      ) : (
        <Ionicons name="cloud-upload-outline" size={24} color="#999" />
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f7f7f8' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  title: { fontSize: 20, fontWeight: 'bold', color: '#000' },
  section: { fontSize: 14, fontWeight: '700', color: '#666', marginTop: 18, marginBottom: 8, letterSpacing: 0.5 },
  label: { fontSize: 12, color: '#666', marginBottom: 4 },
  input: { backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 14, paddingVertical: Platform.OS === 'ios' ? 14 : 10, fontSize: 16, borderWidth: 1, borderColor: '#eee' },
  docSlot: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', padding: 14, borderRadius: 14, marginBottom: 10, borderWidth: 1, borderColor: '#eee' },
  docTitle: { fontSize: 15, fontWeight: '600' },
  docHint: { fontSize: 12, color: '#999', marginTop: 2 },
  docPreview: { width: 50, height: 50, borderRadius: 8, backgroundColor: '#eee' },
  docCheck: { backgroundColor: '#10b981', alignItems: 'center', justifyContent: 'center' },
  submit: { marginTop: 30, backgroundColor: '#f59e0b', padding: 18, borderRadius: 16, alignItems: 'center' },
  submitText: { color: '#000', fontWeight: '700', fontSize: 16 },
  disabled: { opacity: 0.5 },
  badge: { backgroundColor: '#fff', padding: 14, borderRadius: 12, marginBottom: 14, borderLeftWidth: 4, borderLeftColor: '#999' },
  badgePending: { borderLeftColor: '#f59e0b' },
  badgeOk: { borderLeftColor: '#10b981' },
  badgeBad: { borderLeftColor: '#ef4444' },
  badgeText: { fontSize: 14, fontWeight: '700' },
  badgeReason: { fontSize: 12, color: '#666', marginTop: 4 },
});
