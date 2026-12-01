/*
  Warnings:

  - Added the required column `estimate_version` to the `estimate_revisions` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "estimate_revisions" ADD COLUMN     "boq_version" INTEGER,
ADD COLUMN     "estimate_version" INTEGER NOT NULL;
