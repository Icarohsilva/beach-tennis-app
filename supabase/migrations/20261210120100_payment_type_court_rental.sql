-- supabase/migrations/20261210120100_payment_type_court_rental.sql
-- SOMENTE alter type: valor novo de enum não pode ser usado na mesma transação em que foi
-- criado, e `db push` roda cada arquivo numa transação — por isso ele mora sozinho aqui,
-- antes de 20261210120300_rentals.sql, que já o usa (`type = 'court_rental'`). Mesma
-- convenção de 20260826000850_payment_transaction_type_tournament_entry.sql.
alter type payment_transaction_type add value if not exists 'court_rental';
