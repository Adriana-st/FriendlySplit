/**
 * Fills the database with the sample data in test-data/friendlysplit-testdata.json.
 * Run with:  npm run seed
 * WARNING: this deletes everything already in the users, refresh tokens, trips, participants and expenses collections.
 * The two users can log in with the email and password in the JSON file (passwords are hashed here, never stored as text).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import argon2 from 'argon2';
import { connectDB, disconnectDB } from '../src/config/database';
import { ExpenseModel } from '../src/models/expenses';
import { ParticipantModel } from '../src/models/participants';
import { TripModel } from '../src/models/trips';
import { UserModel } from '../src/models/users';
import { RefreshTokenModel } from '../src/models/refreshToken';
import { hashOptions } from '../src/services/auth';

interface SeedUser {
  _id: string;
  name: string;
  email: string;
  password: string;
}

const seed = async (): Promise<void> => {
  const file = join(__dirname, '..', 'test-data', 'friendlysplit-testdata.json');
  const data = JSON.parse(readFileSync(file, 'utf8'));

  await connectDB();
  await Promise.all([
    UserModel.deleteMany({}),
    RefreshTokenModel.deleteMany({}), 
    TripModel.deleteMany({}),
    ParticipantModel.deleteMany({}),
    ExpenseModel.deleteMany({}),
  ]);
  await UserModel.init();        // make sure the unique email index exists
  await ParticipantModel.init(); // make sure the unique (trip, email) index exists

  // Hash each password the same way as POST /auth/register
  const users = [];
  for (const user of data.users as SeedUser[]) {
    const passwordHash = await argon2.hash(user.password, hashOptions);
    users.push({ _id: user._id, name: user.name, email: user.email, passwordHash });
  }

  await UserModel.insertMany(users);
  await TripModel.insertMany(data.trips);
  await ParticipantModel.insertMany(data.participants);
  await ExpenseModel.insertMany(data.expenses);

  console.log(
    `Seeded ${users.length} users, ${data.trips.length} trips, ${data.participants.length} participants and ${data.expenses.length} expenses`
  );
  await disconnectDB();
};

seed().catch((error) => {
  console.error('Seeding failed', error);
  process.exit(1);
});
