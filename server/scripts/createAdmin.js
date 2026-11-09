const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const readline = require('readline');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { Admin } = require('../models');

// Helper to prompt for input (with optional hidden/masked input)
function askQuestion(query, isPassword = false) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    if (!isPassword) {
      rl.question(query, (answer) => {
        rl.close();
        resolve(answer.trim());
      });
    } else {
      process.stdout.write(query);
      let password = '';

      const onData = (char) => {
        char = char.toString();

        switch (char) {
          case '\n':
          case '\r':
          case '\u0004':
            process.stdin.removeListener('data', onData);
            process.stdin.setRawMode(false);
            process.stdout.write('\n');
            rl.close();
            resolve(password);
            break;
          case '\u0003': // Ctrl+C
            process.exit(1);
            break;
          case '\b':
          case '\x7f': // Backspace
            if (password.length > 0) {
              password = password.slice(0, -1);
              process.stdout.write('\b \b');
            }
            break;
          default:
            password += char;
            process.stdout.write('*');
            break;
        }
      };

      if (process.stdin.isTTY) {
        process.stdin.setRawMode(true);
      }
      process.stdin.resume();
      process.stdin.on('data', onData);
    }
  });
}

async function createAdmin() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('Error: MONGODB_URI not found in server/.env');
    process.exit(1);
  }

  try {
    await mongoose.connect(uri);
    console.log('Connected to MongoDB Atlas.');

    const isForce = process.argv.includes('--force');
    const existingCount = await Admin.countDocuments();

    if (existingCount > 0 && !isForce) {
      console.error(
        `\nAn admin already exists (${existingCount} found). Operation aborted.\nUse 'npm run create-admin -- --force' if you intend to create an additional admin.\n`
      );
      process.exit(1);
    }

    console.log('\n=== Create Administrator Account ===');

    const name = await askQuestion('Admin Name: ');
    if (!name) {
      console.error('Error: Name is required.');
      process.exit(1);
    }

    const email = await askQuestion('Admin Email: ');
    const emailRegex = /^\S+@\S+\.\S+$/;
    if (!email || !emailRegex.test(email)) {
      console.error('Error: Please enter a valid email address.');
      process.exit(1);
    }

    const existingEmail = await Admin.findOne({ email: email.toLowerCase() });
    if (existingEmail) {
      console.error('Error: An admin with this email already exists.');
      process.exit(1);
    }

    const password = await askQuestion('Enter Password (min 10 characters): ', true);
    if (!password || password.length < 10) {
      console.error('Error: Password must be at least 10 characters long.');
      process.exit(1);
    }

    const confirmPassword = await askQuestion('Confirm Password: ', true);
    if (password !== confirmPassword) {
      console.error('Error: Passwords do not match.');
      process.exit(1);
    }

    console.log('Hashing password and saving admin...');
    const saltRounds = 12;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    const admin = await Admin.create({
      name,
      email: email.toLowerCase(),
      passwordHash,
      role: 'admin',
      isActive: true,
    });

    console.log(`\nAdministrator "${admin.name}" (${admin.email}) created successfully.`);
  } catch (err) {
    console.error('Failed to create admin:', err.message);
  } finally {
    await mongoose.disconnect();
    process.exit(0);
  }
}

createAdmin();

