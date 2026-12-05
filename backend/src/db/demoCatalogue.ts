interface DemoWholesalerSeed {
  email: string;
  fullName: string;
  products: Array<{
    sku: string;
    name: string;
    description: string;
    price: string;
    stock: number;
  }>;
}

export const DEMO_WHOLESALERS: DemoWholesalerSeed[] = [
  {
    email: 'ramesh.electronics@dev.local',
    fullName: 'Ramesh Electronics',
    products: [
      {
        sku: 'KB-001',
        name: 'Wireless Keyboard',
        description: 'Compact 2.4GHz wireless office keyboard',
        price: '1450.00',
        stock: 45,
      },
      {
        sku: 'MS-001',
        name: 'Wireless Mouse',
        description: 'Ergonomic optical wireless mouse',
        price: '850.00',
        stock: 80,
      },
      {
        sku: 'CB-001',
        name: 'HDMI Cable',
        description: '2m high-speed braided HDMI cable',
        price: '650.00',
        stock: 100,
      },
      {
        sku: 'MK-001',
        name: 'Mechanical Keyboard',
        description: 'Tactile mechanical keyboard with aluminum top plate',
        price: '3500.00',
        stock: 20,
      },
    ],
  },
  {
    email: 'everest.it@dev.local',
    fullName: 'Everest IT Supplies',
    products: [
      {
        sku: 'MN-001',
        name: 'LED Monitor',
        description: '24-inch Full HD IPS office LED monitor',
        price: '16500.00',
        stock: 12,
      },
      {
        sku: 'HB-001',
        name: 'USB-C Hub',
        description: '6-in-1 USB-C multiport hub with HDMI and USB 3.0',
        price: '2250.00',
        stock: 35,
      },
      {
        sku: 'WC-001',
        name: 'Webcam',
        description: '1080p HD autofocus USB webcam with dual mic',
        price: '3200.00',
        stock: 18,
      },
      {
        sku: 'RT-001',
        name: 'Wi-Fi Router',
        description: 'Dual-band AC1200 wireless router',
        price: '2800.00',
        stock: 25,
      },
    ],
  },
  {
    email: 'lumbini.traders@dev.local',
    fullName: 'Lumbini Computer Traders',
    products: [
      {
        sku: 'LS-001',
        name: 'Laptop Stand',
        description: 'Adjustable ventilated aluminum laptop stand',
        price: '1800.00',
        stock: 24,
      },
      {
        sku: 'SSD-001',
        name: 'External SSD',
        description: '500GB USB 3.2 portable solid-state drive',
        price: '6500.00',
        stock: 5,
      },
      {
        sku: 'LB-001',
        name: 'Laptop Bag',
        description: 'Water-resistant 15.6-inch padded laptop backpack',
        price: '1250.00',
        stock: 40,
      },
      {
        sku: 'USB-001',
        name: 'USB Flash Drive',
        description: '64GB USB 3.0 metal flash drive',
        price: '950.00',
        stock: 60,
      },
    ],
  },
];

const additions = [
  [
    {
      sku: 'KB-002',
      name: 'Compact wireless keyboard',
      description: 'Designed for everyday desktop input.',
      price: '1750.00',
      stock: 0,
    },
    {
      sku: 'KB-003',
      name: 'Low-profile keyboard',
      description: 'For shared workstations.',
      price: '2200.00',
      stock: 13,
    },
    {
      sku: 'MS-002',
      name: 'Travel wireless mouse',
      description: 'Designed for everyday pointer control.',
      price: '680.00',
      stock: 7,
    },
    {
      sku: 'MS-003',
      name: 'Silent wireless mouse',
      description: 'For quiet desks.',
      price: '1050.00',
      stock: 20,
    },
    {
      sku: 'CB-002',
      name: 'HDMI cable 1 m',
      description: 'Designed for everyday display connections.',
      price: '550.00',
      stock: 14,
    },
    {
      sku: 'CB-003',
      name: 'HDMI cable 3 m',
      description: 'For longer display connections.',
      price: '950.00',
      stock: 27,
    },
    {
      sku: 'MK-002',
      name: 'Linear mechanical keyboard',
      description: 'Designed for everyday typing.',
      price: '3900.00',
      stock: 21,
    },
    {
      sku: 'MK-003',
      name: 'Quiet tactile keyboard',
      description: 'For quiet typing.',
      price: '4200.00',
      stock: 0,
    },
    {
      sku: 'NB-002',
      name: '14-inch business laptop',
      description: 'Designed for everyday mobile computing.',
      price: '74000.00',
      stock: 16,
    },
    {
      sku: 'NB-003',
      name: '16-inch workstation laptop',
      description: 'For larger desktop workloads.',
      price: '132000.00',
      stock: 29,
    },
    {
      sku: 'PR-002',
      name: 'Desktop laser printer',
      description: 'Designed for everyday document printing.',
      price: '18500.00',
      stock: 3,
    },
    {
      sku: 'PR-003',
      name: 'Duplex office printer',
      description: 'For double-sided documents.',
      price: '32000.00',
      stock: 16,
    },
  ],
  [
    {
      sku: 'MN-002',
      name: '27-inch QHD monitor',
      description: 'Designed for everyday screen work.',
      price: '29500.00',
      stock: 28,
    },
    {
      sku: 'MN-003',
      name: '24-inch high-refresh monitor',
      description: 'For fast-moving screen content.',
      price: '22500.00',
      stock: 7,
    },
    {
      sku: 'HB-002',
      name: 'USB-C travel hub',
      description: 'Designed for everyday peripheral connections.',
      price: '1850.00',
      stock: 1,
    },
    {
      sku: 'HB-003',
      name: 'USB-C desktop hub',
      description: 'For a fixed desktop setup.',
      price: '3650.00',
      stock: 14,
    },
    {
      sku: 'WC-002',
      name: 'Full HD conference webcam',
      description: 'Designed for everyday video calls.',
      price: '3600.00',
      stock: 8,
    },
    {
      sku: 'WC-003',
      name: '4K desktop webcam',
      description: 'For high-resolution calls.',
      price: '7950.00',
      stock: 21,
    },
    {
      sku: 'RT-002',
      name: 'Dual-band gigabit router',
      description: 'Designed for everyday wireless networking.',
      price: '4150.00',
      stock: 15,
    },
    {
      sku: 'RT-003',
      name: 'Wi-Fi 6 router',
      description: 'For busy home networks.',
      price: '6900.00',
      stock: 28,
    },
    {
      sku: 'HP-002',
      name: 'Wireless headphones',
      description: 'Designed for everyday private listening.',
      price: '4200.00',
      stock: 23,
    },
    {
      sku: 'HP-003',
      name: 'Studio headphones',
      description: 'For studio monitoring.',
      price: '6900.00',
      stock: 2,
    },
  ],
  [
    {
      sku: 'LS-002',
      name: 'Folding laptop stand',
      description: 'Designed for everyday laptop positioning.',
      price: '1600.00',
      stock: 22,
    },
    {
      sku: 'LS-003',
      name: 'Desk laptop riser',
      description: 'For elevated desk setups.',
      price: '2400.00',
      stock: 1,
    },
    {
      sku: 'SSD-002',
      name: 'Portable SSD 1 TB',
      description: 'Designed for everyday file backups.',
      price: '9900.00',
      stock: 29,
    },
    {
      sku: 'SSD-003',
      name: 'Portable SSD 2 TB',
      description: 'For large backup libraries.',
      price: '17800.00',
      stock: 8,
    },
    {
      sku: 'LB-002',
      name: '14-inch laptop backpack',
      description: 'Designed for everyday carrying equipment.',
      price: '1500.00',
      stock: 2,
    },
    {
      sku: 'LB-003',
      name: '17-inch laptop backpack',
      description: 'For larger notebooks.',
      price: '2100.00',
      stock: 15,
    },
    {
      sku: 'USB-002',
      name: '128 GB flash drive',
      description: 'Designed for everyday file transfers.',
      price: '1550.00',
      stock: 9,
    },
    {
      sku: 'USB-003',
      name: '256 GB flash drive',
      description: 'For portable storage.',
      price: '2750.00',
      stock: 22,
    },
    {
      sku: 'SP-002',
      name: 'USB desktop speaker',
      description: 'Designed for everyday desktop audio.',
      price: '1600.00',
      stock: 30,
    },
    {
      sku: 'SP-003',
      name: 'Bluetooth bookshelf speaker',
      description: 'For wireless listening.',
      price: '3800.00',
      stock: 9,
    },
  ],
];
DEMO_WHOLESALERS.forEach((supplier, index) => supplier.products.push(...additions[index]!));
export const demoMedia: Record<string, { category: string; imageKey: string }> = {
  KB: {
    category: 'Accessories',
    imageKey: 'keyboard',
  },
  MS: {
    category: 'Accessories',
    imageKey: 'mouse',
  },
  CB: {
    category: 'Accessories',
    imageKey: 'cable',
  },
  MK: {
    category: 'Accessories',
    imageKey: 'mechanical-keyboard',
  },
  MN: {
    category: 'Displays',
    imageKey: 'monitor',
  },
  HB: {
    category: 'Accessories',
    imageKey: 'hub',
  },
  WC: {
    category: 'Office',
    imageKey: 'webcam',
  },
  RT: {
    category: 'Networking',
    imageKey: 'router',
  },
  LS: {
    category: 'Accessories',
    imageKey: 'stand',
  },
  SSD: {
    category: 'Storage',
    imageKey: 'ssd',
  },
  LB: {
    category: 'Accessories',
    imageKey: 'bag',
  },
  USB: {
    category: 'Storage',
    imageKey: 'flash-drive',
  },
  NB: {
    category: 'Computers',
    imageKey: 'laptop',
  },
  HP: {
    category: 'Audio',
    imageKey: 'headphones',
  },
  SP: {
    category: 'Audio',
    imageKey: 'speaker',
  },
  PR: {
    category: 'Office',
    imageKey: 'printer',
  },
};
