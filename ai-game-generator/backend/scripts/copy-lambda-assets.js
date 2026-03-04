#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

function copyFile(src, dest) {
  const destDir = path.dirname(dest);
  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true });
  }
  fs.copyFileSync(src, dest);
}

function copyDirectory(src, dest) {
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(dest, { recursive: true });
  }

  const entries = fs.readdirSync(src, { withFileTypes: true });
  
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    
    if (entry.isDirectory()) {
      copyDirectory(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function findAndCopyPackageJson(srcDir, distDir) {
  const srcLambdaDir = path.join(srcDir, 'lambda');
  const distLambdaDir = path.join(distDir, 'lambda');

  if (!fs.existsSync(srcLambdaDir)) {
    console.log('No lambda directory found in src');
    return;
  }

  const lambdaFunctions = fs.readdirSync(srcLambdaDir, { withFileTypes: true })
    .filter(dirent => dirent.isDirectory())
    .map(dirent => dirent.name);

  for (const functionName of lambdaFunctions) {
    const srcPackageJson = path.join(srcLambdaDir, functionName, 'package.json');
    const destPackageJson = path.join(distLambdaDir, functionName, 'package.json');

    if (fs.existsSync(srcPackageJson)) {
      copyFile(srcPackageJson, destPackageJson);
      console.log(`Copied package.json for ${functionName}`);
      
      // Install dependencies for the Lambda function
      const { execSync } = require('child_process');
      const lambdaDir = path.join(distLambdaDir, functionName);
      
      try {
        console.log(`Installing dependencies for ${functionName}...`);
        execSync('npm install --production', { 
          cwd: lambdaDir, 
          stdio: 'inherit' 
        });
        console.log(`Dependencies installed for ${functionName}`);
        
        // Remove problematic binary files and directories
        const binDir = path.join(lambdaDir, 'node_modules', '.bin');
        if (fs.existsSync(binDir)) {
          fs.rmSync(binDir, { recursive: true, force: true });
          console.log(`Removed .bin directory for ${functionName}`);
        }
        
        // Remove TypeScript files to reduce package size
        execSync('find node_modules -name "*.ts" -type f -delete', { 
          cwd: lambdaDir, 
          stdio: 'inherit' 
        });
        execSync('find node_modules -name "*.d.ts" -type f -delete', { 
          cwd: lambdaDir, 
          stdio: 'inherit' 
        });
        console.log(`Cleaned up TypeScript files for ${functionName}`);
        
      } catch (error) {
        console.error(`Failed to install dependencies for ${functionName}:`, error.message);
      }
    }

    // Copy agents directory to each Lambda function that needs it
    if (functionName === 'agent-orchestrator') {
      const srcAgentsDir = path.join(distDir, 'agents');
      const destAgentsDir = path.join(distLambdaDir, functionName, 'agents');
      
      if (fs.existsSync(srcAgentsDir)) {
        copyDirectory(srcAgentsDir, destAgentsDir);
        console.log(`Copied agents directory to ${functionName}`);
        
        // Update the compiled JavaScript to use local paths
        const indexJsPath = path.join(distLambdaDir, functionName, 'index.js');
        if (fs.existsSync(indexJsPath)) {
          let content = fs.readFileSync(indexJsPath, 'utf8');
          content = content.replace(/require\("\.\.\/\.\.\/agents\//g, 'require("./agents/');
          fs.writeFileSync(indexJsPath, content);
          console.log(`Updated import paths in ${functionName}/index.js`);
        }
      }
    }
  }
}

// Main execution
const srcDir = path.join(__dirname, '..', 'src');
const distDir = path.join(__dirname, '..', 'dist');

findAndCopyPackageJson(srcDir, distDir);
console.log('Lambda assets copy completed');