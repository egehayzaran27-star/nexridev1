/**
 * Async controller'larda try/catch kalabalığını kaldırır.
 *   router.get('/x', asyncHandler(async (req,res) => { ... }))
 */
module.exports = (fn) => (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
};
