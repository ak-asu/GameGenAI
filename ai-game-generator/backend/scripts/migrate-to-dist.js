#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

console.log('🔄 Migrating from lib/ to dist/ directory...');

const backendDir = path.join(__dirname, '..');
const libDir = path.join(backendDir, 'lib');
const distDir = path.join(backendDir, 'dist');

// Remove old lib directory if it exists
if (fs.existsSync(libDir)) {
  console.log('🗑️  Removing old lib/ directory...');
  fs.rmSync(libDir, { recursive: true, force: true });
  console.log('✅ Old lib/ directory removed');
}

// Remove old dist directory if it exists (for clean rebuild)
if (fs.existsSync(distDir)) {
  console.log('🗑️  Removing old dist/ directory for clean rebuild...');
  fs.rmSync(distDir, { recursive: true, force: true });
  console.log('✅ Old dist/ directory removed');
}

console.log('✅ Migration preparation complete!');
console.log('\n📋 Next steps:');
console.log('1. Run: npm run build');
console.log('2. Run: npm run deploy (if deploying to AWS)');
console.log('\n🎯 Your build output will now go to dist/ instead of lib/');