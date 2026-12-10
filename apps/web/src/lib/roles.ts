export type Role = 'seller' | 'forwarder' | 'buyer' | 'insurer';

export const PARTIES: Record<Role, { name: string; org: string; where: string }> = {
  seller: { name: 'Seller', org: 'Ceylon Fresh Seafoods (Pvt) Ltd', where: 'Negombo, Sri Lanka' },
  forwarder: {
    name: 'Freight forwarder',
    org: 'Lanka Reefer Logistics',
    where: 'Colombo, Sri Lanka',
  },
  buyer: { name: 'Buyer', org: 'Noordzee Seafood Import B.V.', where: 'Rotterdam, Netherlands' },
  insurer: { name: 'Insurer', org: 'Cargo insurer (view only)', where: '' },
};

export const STAGES = [
  { id: 'sealed', label: 'Packed and sealed at packhouse', from: 'seller', to: 'forwarder' },
  { id: 'loaded', label: 'Loaded on vessel, Colombo', from: 'forwarder', to: 'forwarder' },
  { id: 'delivered', label: 'Delivered to buyer, Rotterdam', from: 'forwarder', to: 'buyer' },
] as const;

export type StageId = (typeof STAGES)[number]['id'];
