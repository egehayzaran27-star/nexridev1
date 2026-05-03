const Station = require('../models/station.model');

class StationRepository {
    async getAll() {
        return await Station.find().sort({ name: 1 });
    }

    async create(data) {
        const station = new Station(data);
        return await station.save();
    }

    async delete(id) {
        return await Station.findByIdAndDelete(id);
    }

    async seed() {
        const count = await Station.countDocuments();
        if (count === 0) {
            const defaultStations = [
                { name: "Kızılay Merkez Taksi", lat: 39.9208, lng: 32.8541 },
                { name: "Tunalı Hilmi Taksi", lat: 39.9075, lng: 32.8625 },
                { name: "Bahçelievler 7. Cad. Taksi", lat: 39.9247, lng: 32.8228 },
                { name: "Çankaya Atakule Taksi", lat: 39.8860, lng: 32.8548 },
                { name: "Esat Dörtyol Taksi", lat: 39.9110, lng: 32.8690 },
                { name: "Yenimahalle Metro Taksi", lat: 39.9670, lng: 32.8020 },
                { name: "Keçiören Belediye Taksi", lat: 39.9780, lng: 32.8650 },
                { name: "Anıttepe Taksi", lat: 39.9270, lng: 32.8420 }
            ];
            await Station.insertMany(defaultStations);
            return true;
        }
        return false;
    }
}

module.exports = new StationRepository();
