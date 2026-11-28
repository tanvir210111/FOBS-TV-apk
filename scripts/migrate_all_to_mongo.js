/**
 * FOBS TV - One-Time & Recurring MongoDB Master Migration Script
 * Migrates all movies, series, episodes, and special sections directly to MongoDB collections
 */

const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://fobsApp:Khan%407719@127.0.0.1:27017/fobstv?authSource=fobstv';

const MovieSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  title: { type: String, required: true, index: true },
  type: { type: String, default: 'movie' },
  isCustom: { type: Boolean, default: false },
  addedAt: { type: Date, default: Date.now }
}, { strict: false, versionKey: false });

const SeriesSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  title: { type: String, required: true, index: true },
  type: { type: String, default: 'series' },
  isCustom: { type: Boolean, default: false },
  addedAt: { type: Date, default: Date.now }
}, { strict: false, versionKey: false });

const SpecialSectionSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, index: true },
  banglaSubtitle: [{ type: String }],
  fobsSpecial: [{ type: String }],
  badges: { type: Object, default: {} },
  updatedAt: { type: Date, default: Date.now }
}, { strict: false, versionKey: false });

async function runMigration() {
  console.log('🚀 Connecting to MongoDB:', MONGODB_URI.replace(/:([^:@]+)@/, ':****@'));
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  console.log('✅ Connected to MongoDB!');

  const Movie = mongoose.models.Movie || mongoose.model('Movie', MovieSchema);
  const Series = mongoose.models.Series || mongoose.model('Series', SeriesSchema);
  const SpecialSection = mongoose.models.SpecialSection || mongoose.model('SpecialSection', SpecialSectionSchema);

  // 1. Read files
  const contentFile = path.join(__dirname, '..', 'data', 'content.json');
  const customFile = path.join(__dirname, '..', 'data', 'custom_catalog.local.json');
  const specialFile = path.join(__dirname, '..', 'data', 'special_sections.local.json');

  let contentData = { movies: [], series: [] };
  if (fs.existsSync(contentFile)) {
    try {
      contentData = JSON.parse(fs.readFileSync(contentFile, 'utf8'));
    } catch (e) {
      console.error('Error reading content.json:', e.message);
    }
  }

  let customData = { movies: [], series: [] };
  if (fs.existsSync(customFile)) {
    try {
      customData = JSON.parse(fs.readFileSync(customFile, 'utf8'));
    } catch (e) {
      console.error('Error reading custom_catalog.local.json:', e.message);
    }
  }

  // Merge custom into content data
  const moviesMap = new Map();
  for (const m of (contentData.movies || [])) {
    if (m && m.id) moviesMap.set(String(m.id), { ...m });
  }
  for (const m of (customData.movies || [])) {
    if (m && m.id) {
      const ex = moviesMap.get(String(m.id)) || {};
      moviesMap.set(String(m.id), { ...ex, ...m, isCustom: true });
    }
  }

  const seriesMap = new Map();
  for (const s of (contentData.series || [])) {
    if (s && s.id) seriesMap.set(String(s.id), { ...s });
  }
  for (const s of (customData.series || [])) {
    if (s && s.id) {
      const ex = seriesMap.get(String(s.id)) || {};
      seriesMap.set(String(s.id), { ...ex, ...s, isCustom: true });
    }
  }

  const allMovies = Array.from(moviesMap.values());
  const allSeries = Array.from(seriesMap.values());

  console.log(`📦 Found ${allMovies.length} movies and ${allSeries.length} series to migrate.`);

  // 2. Bulk upsert Movies
  if (allMovies.length > 0) {
    console.log('⏳ Upserting movies to MongoDB...');
    const movieOps = allMovies.map(m => {
      const clean = { ...m };
      delete clean._id;
      return {
        updateOne: {
          filter: { id: m.id },
          update: { $set: clean },
          upsert: true
        }
      };
    });
    // Chunk in batches of 200
    for (let i = 0; i < movieOps.length; i += 200) {
      const chunk = movieOps.slice(i, i + 200);
      await Movie.bulkWrite(chunk, { ordered: false });
    }
    console.log(`✅ ${allMovies.length} movies successfully written to MongoDB!`);
  }

  // 3. Bulk upsert Series
  if (allSeries.length > 0) {
    console.log('⏳ Upserting series to MongoDB...');
    const seriesOps = allSeries.map(s => {
      const clean = { ...s };
      delete clean._id;
      return {
        updateOne: {
          filter: { id: s.id },
          update: { $set: clean },
          upsert: true
        }
      };
    });
    for (let i = 0; i < seriesOps.length; i += 100) {
      const chunk = seriesOps.slice(i, i + 100);
      await Series.bulkWrite(chunk, { ordered: false });
    }
    console.log(`✅ ${allSeries.length} series successfully written to MongoDB!`);
  }

  // 4. Upsert Special Sections
  if (fs.existsSync(specialFile)) {
    try {
      const specialData = JSON.parse(fs.readFileSync(specialFile, 'utf8'));
      await SpecialSection.findOneAndUpdate(
        { key: 'special_sections' },
        {
          $set: {
            banglaSubtitle: Array.isArray(specialData.banglaSubtitle) ? specialData.banglaSubtitle : [],
            fobsSpecial: Array.isArray(specialData.fobsSpecial) ? specialData.fobsSpecial : [],
            badges: specialData.badges || {},
            updatedAt: new Date()
          }
        },
        { upsert: true }
      );
      console.log('✅ Special sections successfully written to MongoDB!');
    } catch (e) {
      console.warn('Special sections migration warning:', e.message);
    }
  }

  // 5. Final Verification
  const totalMoviesMongo = await Movie.countDocuments();
  const totalSeriesMongo = await Series.countDocuments();
  const specialDoc = await SpecialSection.findOne({ key: 'special_sections' });

  console.log('\n========================================');
  console.log('🎉 MIGRATION COMPLETED SUCCESSFULLY!');
  console.log(`📽️ Movies in MongoDB: ${totalMoviesMongo}`);
  console.log(`📺 Series in MongoDB: ${totalSeriesMongo}`);
  console.log(`🏷️ FOBS Special IDs in MongoDB: ${specialDoc?.fobsSpecial?.length || 0}`);
  console.log(`🏷️ Bangla Subtitle IDs in MongoDB: ${specialDoc?.banglaSubtitle?.length || 0}`);
  console.log('========================================\n');

  await mongoose.disconnect();
}

runMigration().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
