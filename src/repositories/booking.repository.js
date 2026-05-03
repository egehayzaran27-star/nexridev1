const userDb = require('../../user-db');

/**
 * Booking domain'ine dair tüm DB erişimini tek noktada toplar.
 * İçeride henüz user-db.js'in fonksiyonlarına delegasyon yapıyor;
 * tam parçalama tamamlandığında SQL doğrudan buraya taşınacak.
 */
class BookingRepository {
    static getById(id) {
        return userDb.getBookingById(Number(id));
    }
    static getByUserId(userId) {
        return userDb.getBookingsByUserId(Number(userId));
    }
    static getAllPaginated(limit = 50, offset = 0) {
        return userDb.getAllBookingsPaginated(limit, offset);
    }
    static create(payload) {
        return userDb.addBooking(payload);
    }
    static updateStatus(id, status) {
        return userDb.updateBookingStatus(Number(id), status);
    }
    static cancelWithRefund(id) {
        return userDb.cancelBookingWithRefund(Number(id));
    }
    static addRating(payload) {
        return userDb.addRating(payload);
    }
    static search(query) {
        return userDb.searchBookings(query);
    }
}

module.exports = BookingRepository;
