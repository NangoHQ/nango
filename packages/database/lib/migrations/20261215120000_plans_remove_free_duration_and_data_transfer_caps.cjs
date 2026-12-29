exports.config = { transaction: true };

/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
    await knex('plans').where('name', 'free').update({
        function_duration_seconds_max: null,
        data_transfer_max: null
    });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function () {};
