-- Accounts created or reset by an admin must choose their own password at first sign-in.
ALTER TABLE `User` ADD COLUMN `mustChangePassword` BOOLEAN NOT NULL DEFAULT false;
