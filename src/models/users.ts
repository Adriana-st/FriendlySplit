import { Schema, model } from 'mongoose';
import { z } from 'zod';

// What a user looks like in the database
export interface IUser {
  name: string;
  email: string;
  passwordHash: string; // argon2id hash
}

// One document per account. Trips belong to a user (Trip.owner).
const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // select: false - find() and findOne() leave the hash out unless we ask for it with '+passwordHash'
    passwordHash: { type: String, required: true, select: false },
  },
  { timestamps: true, versionKey: false }
);

export const UserModel = model<IUser>('User', userSchema);

/**
 * @openapi
 * components:
 *   schemas:
 *     RegisterInput:
 *       type: object
 *       required:
 *         - name
 *         - email
 *         - password
 *       properties:
 *         name:
 *           type: string
 *           maxLength: 60
 *           example: Adri
 *         email:
 *           type: string
 *           format: email
 *           example: adri@example.com
 *         password:
 *           type: string
 *           minLength: 8
 *           maxLength: 64
 *           example: a long password
 *     LoginInput:
 *       type: object
 *       required:
 *         - email
 *         - password
 *       properties:
 *         email:
 *           type: string
 *           format: email
 *           example: adri@example.com
 *         password:
 *           type: string
 *           example: a long password
 *     User:
 *       type: object
 *       description: A user as the API returns it (never with the password hash)
 *       properties:
 *         _id:
 *           $ref: '#/components/schemas/ObjectId'
 *         name:
 *           type: string
 *           example: Adri
 *         email:
 *           type: string
 *           example: adri@example.com
 */

// Zod schemas for the body of POST /auth/register and POST /auth/login.
export const registerZSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(60),
  email: z.string().trim().toLowerCase().pipe(z.email('Must be a valid email address').max(100)),
  password: z.string().min(8, 'Password must be at least 8 characters').max(64),
});

export const loginZSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Must be a valid email address')),
  password: z.string().min(1, 'Password is required').max(64),
});
