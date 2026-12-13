import { Schema, model } from 'mongoose';

// One document per logged-in browser or device.
// Only a SHA-256 hash of the refresh token is stored, so a database leak gives no working tokens.
const refreshTokenSchema = new Schema(
  {
    // unique: creates an index, so lookups by hash are fast and the same hash can't be saved twice
    tokenHash: { type: String, required: true, unique: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // Time to live index: MongoDB deletes the document automatically once this date passes
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true }
);

export const RefreshTokenModel = model('RefreshToken', refreshTokenSchema);
