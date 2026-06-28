import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { AuthService } from '../auth.service';
import { PrismaService } from '@/database/prisma.service';
import { RedisService } from '@/redis/redis.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { hashToken } from '@/common/utils';

// ── Mocks ──────────────────────────────────────────────────────────────────

const mockUser = {
  id: 'user-uuid-1',
  email: 'test@example.com',
  passwordHash: '',
  firstName: 'Test',
  lastName: 'User',
  role: 'CUSTOMER',
  isEmailVerified: true,
  isBanned: false,
  failedLoginAttempts: 0,
  lockedUntil: null,
  lastLoginAt: null,
  avatarUrl: null,
  bannedAt: null,
  bannedReason: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const mockPrisma = {
  user: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  refreshToken: {
    create: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  emailVerification: {
    create: jest.fn(),
    updateMany: jest.fn(),
    findFirst: jest.fn(),
    update: jest.fn(),
  },
  passwordReset: {
    create: jest.fn(),
    findFirst: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  $transaction: jest.fn((ops) => Promise.all(ops)),
};

const mockRedis = {
  get: jest.fn(),
  set: jest.fn(),
  del: jest.fn(),
  exists: jest.fn(),
  KEYS: {
    EMAIL_OTP: (id: string) => `otp:${id}`,
    REFRESH_TOKEN_FAMILY: (id: string) => `rt:family:${id}`,
  },
};

const mockJwt = {
  sign: jest.fn().mockReturnValue('mock.access.token'),
};

const mockConfig = {
  get: jest.fn((key: string, def?: unknown) => {
    const cfg: Record<string, unknown> = {
      'bcrypt.rounds': 10,
      'jwt.accessSecret': 'test-secret-32-chars-xxxxxxxxxx',
      'jwt.accessExpiresIn': '15m',
      'jwt.refreshSecret': 'test-refresh-secret-32-chars-xxx',
      'jwt.refreshExpiresIn': '7d',
      'app.webUrl': 'http://localhost:3000',
    };
    return cfg[key] ?? def;
  }),
};

const mockNotifications = {
  sendEmail: jest.fn().mockResolvedValue(undefined),
  saveNotification: jest.fn().mockResolvedValue(undefined),
};

// ── Tests ──────────────────────────────────────────────────────────────────

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: RedisService, useValue: mockRedis },
        { provide: JwtService, useValue: mockJwt },
        { provide: ConfigService, useValue: mockConfig },
        { provide: NotificationsService, useValue: mockNotifications },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    jest.clearAllMocks();
  });

  // ── Register ──────────────────────────────────────────────────────────────

  describe('register', () => {
    it('creates a new user and sends verification email', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.user.create.mockResolvedValue({ ...mockUser, isEmailVerified: false });
      mockPrisma.emailVerification.updateMany.mockResolvedValue({ count: 0 });
      mockPrisma.emailVerification.create.mockResolvedValue({ id: 'ev-1' });
      mockRedis.set.mockResolvedValue('OK');

      const result = await service.register({
        email: 'new@example.com',
        firstName: 'Jane',
        lastName: 'Doe',
        password: 'Password@123',
      });

      expect(mockPrisma.user.create).toHaveBeenCalledOnce();
      expect(mockNotifications.sendEmail).toHaveBeenCalledOnce();
      expect(result.userId).toBeDefined();
      expect(result.message).toContain('verification');
    });

    it('throws ConflictException if email already exists', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(mockUser);

      await expect(
        service.register({
          email: 'test@example.com',
          firstName: 'Test',
          lastName: 'User',
          password: 'Password@123',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ── Login ─────────────────────────────────────────────────────────────────

  describe('login', () => {
    beforeEach(async () => {
      mockUser.passwordHash = await bcrypt.hash('Password@123', 10);
    });

    it('returns tokens on valid credentials', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(mockUser);
      mockPrisma.user.update.mockResolvedValue(mockUser);
      mockPrisma.refreshToken.create.mockResolvedValue({ id: 'rt-1' });

      const result = await service.login({ email: 'test@example.com', password: 'Password@123' });

      expect(result.tokens.accessToken).toBe('mock.access.token');
      expect(result.tokens.refreshToken).toBeDefined();
      expect(result.user.email).toBe('test@example.com');
    });

    it('throws UnauthorizedException on wrong password', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(mockUser);
      mockPrisma.user.update.mockResolvedValue({ ...mockUser, failedLoginAttempts: 1 });

      await expect(
        service.login({ email: 'test@example.com', password: 'WrongPassword@1' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('locks account after 5 failed attempts', async () => {
      const lockedUser = { ...mockUser, failedLoginAttempts: 4 };
      mockPrisma.user.findUnique.mockResolvedValue(lockedUser);
      mockPrisma.user.update.mockResolvedValue({ ...lockedUser, failedLoginAttempts: 5, lockedUntil: new Date(Date.now() + 30 * 60 * 1000) });

      await expect(
        service.login({ email: 'test@example.com', password: 'WrongPassword@1' }),
      ).rejects.toThrow(UnauthorizedException);

      expect(mockPrisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ lockedUntil: expect.any(Date) }),
        }),
      );
    });

    it('rejects login for banned users', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ ...mockUser, isBanned: true });

      await expect(
        service.login({ email: 'test@example.com', password: 'Password@123' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('throws UnauthorizedException for non-existent user', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.login({ email: 'ghost@example.com', password: 'Password@123' }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  // ── Refresh Token Rotation ────────────────────────────────────────────────

  describe('refreshTokens', () => {
    it('issues new tokens and revokes old token', async () => {
      const rawToken = 'raw-refresh-token';
      const storedToken = {
        id: 'rt-1',
        userId: mockUser.id,
        tokenHash: hashToken(rawToken),
        familyId: 'family-1',
        isRevoked: false,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        user: mockUser,
      };

      mockPrisma.refreshToken.findUnique.mockResolvedValue(storedToken);
      mockPrisma.refreshToken.update.mockResolvedValue({ ...storedToken, isRevoked: true });
      mockPrisma.refreshToken.create.mockResolvedValue({ id: 'rt-2' });

      const result = await service.refreshTokens(rawToken);

      expect(mockPrisma.refreshToken.update).toHaveBeenCalledWith({
        where: { id: 'rt-1' },
        data: { isRevoked: true },
      });
      expect(result.accessToken).toBe('mock.access.token');
      expect(result.refreshToken).toBeDefined();
    });

    it('detects token reuse and invalidates entire family', async () => {
      const rawToken = 'reused-token';
      const revokedToken = {
        id: 'rt-1',
        userId: mockUser.id,
        tokenHash: hashToken(rawToken),
        familyId: 'family-compromised',
        isRevoked: true,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        user: mockUser,
      };

      mockPrisma.refreshToken.findUnique.mockResolvedValue(revokedToken);
      mockPrisma.refreshToken.updateMany.mockResolvedValue({ count: 3 });

      await expect(service.refreshTokens(rawToken)).rejects.toThrow(UnauthorizedException);

      // Entire family revoked
      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { familyId: 'family-compromised' },
        data: { isRevoked: true },
      });
    });
  });

  // ── Email Verification ────────────────────────────────────────────────────

  describe('verifyEmail', () => {
    it('marks email as verified when OTP matches', async () => {
      const otp = '123456';
      const otpHash = hashToken(otp);

      mockPrisma.user.findUnique.mockResolvedValue({ ...mockUser, isEmailVerified: false });
      mockRedis.get.mockResolvedValue(otpHash);
      mockRedis.del.mockResolvedValue(1);
      mockPrisma.user.update.mockResolvedValue({ ...mockUser, isEmailVerified: true });

      await expect(service.verifyEmail(mockUser.id, otp)).resolves.not.toThrow();
      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: { isEmailVerified: true },
      });
    });
  });
});
