// Налаштування застосунку. Ключ нижче — публічний (publishable), його безпечно тримати у відкритому коді:
// дані захищені входом за паролем і правилами доступу в базі.
export const CONFIG = {
  supabaseUrl: 'https://dtoobmuknwbczjqbysco.supabase.co',
  supabaseKey: 'sb_publishable_BMyZ6qsGhbPSvPscRqFoxw_w3IfJBwl',
  seasonStart: '2026-12-21',
  seasonEnd: '2027-01-04',
  names: { krys: 'Містер Крис', krysolda: 'Міс Крисольда' },
  points: { item: 5, evening: 10, hunt: 15 },
  thresholds: [100, 200, 300],
  maxItemsPerDay: 3,
  maxHunts: 4,
  giftLimit: '20 €',
};
