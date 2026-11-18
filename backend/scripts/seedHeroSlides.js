require('dotenv').config();
const mongoose = require('mongoose');
const HeroSlide = require('../models/HeroSlide');

const SAMPLE_SLIDES = [
  {
    title: 'Tirur Chamber of Commerce',
    description: 'Empowering local commerce, connecting enterprises, and fostering economic prosperity in Tirur, Kerala.',
    altText: 'Tirur Chamber of Commerce - Trade and Commercial Center',
    desktopImage: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=1920&auto=format&fit=crop&q=85',
    image_url: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=1920&auto=format&fit=crop&q=85',
    image_source: 'url',
    wideImage: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=2400&auto=format&fit=crop&q=85',
    wide_image_url: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=2400&auto=format&fit=crop&q=85',
    wide_image_source: 'url',
    mobileImage: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=800&auto=format&fit=crop&q=85',
    mobile_image_url: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=800&auto=format&fit=crop&q=85',
    mobile_image_source: 'url',
    show_text: true,
    buttonText: 'Explore Business Directory →',
    buttonLink: '/directory',
    order: 1,
    active: true,
  },
  {
    title: 'The Commercial Heart of Malappuram',
    description: 'From textiles & gold to modern electronics & dining — discover and support verified local businesses.',
    altText: 'Vibrant Commercial Marketplace of Tirur',
    desktopImage: 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=1920&auto=format&fit=crop&q=85',
    image_url: 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=1920&auto=format&fit=crop&q=85',
    image_source: 'url',
    wideImage: 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=2400&auto=format&fit=crop&q=85',
    wide_image_url: 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=2400&auto=format&fit=crop&q=85',
    wide_image_source: 'url',
    mobileImage: 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=800&auto=format&fit=crop&q=85',
    mobile_image_url: 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=800&auto=format&fit=crop&q=85',
    mobile_image_source: 'url',
    show_text: true,
    buttonText: 'List Your Business FREE →',
    buttonLink: '/list-business',
    order: 2,
    active: true,
  },
  {
    title: 'Grow With Official Chamber Membership',
    description: 'Priority listing, verified digital QR certificates, exclusive ad spots, and direct business opportunities.',
    altText: 'Chamber Membership and Business Partnership',
    desktopImage: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=1920&auto=format&fit=crop&q=85',
    image_url: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=1920&auto=format&fit=crop&q=85',
    image_source: 'url',
    wideImage: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=2400&auto=format&fit=crop&q=85',
    wide_image_url: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=2400&auto=format&fit=crop&q=85',
    wide_image_source: 'url',
    mobileImage: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=800&auto=format&fit=crop&q=85',
    mobile_image_url: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=800&auto=format&fit=crop&q=85',
    mobile_image_source: 'url',
    show_text: true,
    buttonText: 'Become a Member →',
    buttonLink: '/membership',
    order: 3,
    active: true,
  },
];

async function seedHeroSlides() {
  const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/tirur_connect';
  console.log('Connecting to MongoDB at:', mongoUri);
  await mongoose.connect(mongoUri);

  // Clear existing slides with these titles to prevent duplicates
  const titles = SAMPLE_SLIDES.map((s) => s.title);
  await HeroSlide.deleteMany({ title: { $in: titles } });

  const created = await HeroSlide.insertMany(SAMPLE_SLIDES);
  console.log(`Successfully seeded ${created.length} dynamic hero slides!`);

  await mongoose.connection.close();
}

seedHeroSlides().catch((err) => {
  console.error('Failed to seed hero slides:', err);
  process.exit(1);
});
