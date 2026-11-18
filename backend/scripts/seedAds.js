require('dotenv').config();
const mongoose = require('mongoose');
const Ad = require('../models/Ad');

const SAMPLE_ADS = [
  {
    title: 'Malabar Gold & Diamonds',
    adTitle: 'Exclusive Diamond Festival',
    description: 'Flat 20% off on diamond making charges. Visit our Tirur showroom today.',
    placement: 'sidebar-left',
    position: 'left',
    side: 'left',
    sideOrder: 1,
    cardSize: 'large',
    imageUrl: 'https://images.unsplash.com/photo-1515562141207-7a88fb7ce338?w=500&auto=format&fit=crop&q=80',
    image_source: 'url',
    link: 'https://www.google.com',
    status: 'published',
    approval_status: 'approved',
    approved: true,
    enabled: true,
  },
  {
    title: 'Al-Bake Arabian Restaurant',
    adTitle: 'Authentic Mandi & Shawarma',
    description: 'Taste authentic Arabian flavors in the heart of Tirur. Family dining & home delivery.',
    placement: 'sidebar-left',
    position: 'left',
    side: 'left',
    sideOrder: 2,
    cardSize: 'large',
    imageUrl: 'https://images.unsplash.com/photo-1544025162-d76694265947?w=500&auto=format&fit=crop&q=80',
    image_source: 'url',
    link: 'https://www.google.com',
    status: 'published',
    approval_status: 'approved',
    approved: true,
    enabled: true,
  },
  {
    title: 'Prestige Auto Hub',
    adTitle: 'Multi-Brand Car Care & Service',
    description: 'Expert diagnostics, periodic service & detailing with modern technology in Tirur.',
    placement: 'sidebar-right',
    position: 'right',
    side: 'right',
    sideOrder: 1,
    cardSize: 'large',
    imageUrl: 'https://images.unsplash.com/photo-1486006920555-c77dce18193b?w=500&auto=format&fit=crop&q=80',
    image_source: 'url',
    link: 'https://www.google.com',
    status: 'published',
    approval_status: 'approved',
    approved: true,
    enabled: true,
  },
  {
    title: 'Metro Electronics & Mobiles',
    adTitle: 'Mega Exchange Offer',
    description: 'Exchange your old smartphone or appliance for instant discounts + 0% EMI.',
    placement: 'sidebar-right',
    position: 'right',
    side: 'right',
    sideOrder: 2,
    cardSize: 'large',
    imageUrl: 'https://images.unsplash.com/photo-1550009158-9ebf69173e03?w=500&auto=format&fit=crop&q=80',
    image_source: 'url',
    link: 'https://www.google.com',
    status: 'published',
    approval_status: 'approved',
    approved: true,
    enabled: true,
  },
];

async function seedAds() {
  const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/tirur_connect';
  console.log('Connecting to MongoDB at:', mongoUri);
  await mongoose.connect(mongoUri);

  // Clear existing sample ads with these titles to prevent duplicates
  const titles = SAMPLE_ADS.map((a) => a.title);
  await Ad.deleteMany({ title: { $in: titles } });

  const created = await Ad.insertMany(SAMPLE_ADS);
  console.log(`Successfully seeded ${created.length} sample advertisements (Left & Right)!`);

  await mongoose.connection.close();
}

seedAds().catch((err) => {
  console.error('Failed to seed ads:', err);
  process.exit(1);
});
