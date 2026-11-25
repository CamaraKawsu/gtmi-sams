-- GTMI uses rolling enrolment (a class starts once ~20 students are admitted),
-- not semesters. Semester + AcademicYear are replaced by Cohort. Existing data
-- is preserved: every (semester, programme) pair becomes one cohort.

CREATE TABLE `Cohort` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'FORMING',
    `minStudents` INTEGER NOT NULL DEFAULT 20,
    `startDate` DATETIME(3) NULL,
    `endDate` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `deletedAt` DATETIME(3) NULL,
    `programmeId` VARCHAR(191) NOT NULL,
    `legacySemesterId` VARCHAR(191) NULL,

    UNIQUE INDEX `Cohort_code_key`(`code`),
    INDEX `Cohort_programmeId_status_idx`(`programmeId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- One cohort per (semester, programme) that has offerings.
INSERT INTO `Cohort` (`id`, `code`, `status`, `startDate`, `endDate`, `programmeId`, `legacySemesterId`)
SELECT UUID(),
       CONCAT(t.pcode, '-', t.yr, '-', LPAD(t.n, 2, '0')),
       IF(t.isLocked, 'COMPLETED', 'ACTIVE'),
       t.startDate, t.endDate, t.programmeId, t.semesterId
FROM (
  SELECT x.*, ROW_NUMBER() OVER (PARTITION BY x.programmeId, x.yr ORDER BY x.startDate) AS n
  FROM (
    SELECT DISTINCT p.id AS programmeId, p.code AS pcode, s.id AS semesterId,
           s.startDate AS startDate, s.endDate AS endDate, s.isLocked AS isLocked,
           YEAR(s.startDate) AS yr
    FROM `CourseOffering` o
    JOIN `Course` c ON c.id = o.courseId
    JOIN `Programme` p ON p.id = c.programmeId
    JOIN `Semester` s ON s.id = o.semesterId
  ) x
) t;

ALTER TABLE `CourseOffering` ADD COLUMN `cohortId` VARCHAR(191) NULL;
UPDATE `CourseOffering` o
JOIN `Course` c ON c.id = o.courseId
JOIN `Cohort` h ON h.legacySemesterId = o.semesterId AND h.programmeId = c.programmeId
SET o.cohortId = h.id;

ALTER TABLE `Student` ADD COLUMN `cohortId` VARCHAR(191) NULL;
UPDATE `Student` st
SET st.cohortId = (
  SELECT o.cohortId FROM `Registration` r
  JOIN `CourseOffering` o ON o.id = r.offeringId
  WHERE r.studentId = st.id AND r.deletedAt IS NULL AND o.cohortId IS NOT NULL
  LIMIT 1
);

-- The new unique index must exist BEFORE the old (courseId, semesterId) one is
-- dropped: MySQL uses that old index to back the courseId foreign key and
-- refuses to drop it otherwise (error 1553).
CREATE UNIQUE INDEX `CourseOffering_courseId_cohortId_key` ON `CourseOffering`(`courseId`, `cohortId`);
CREATE INDEX `CourseOffering_cohortId_idx` ON `CourseOffering`(`cohortId`);
CREATE INDEX `Student_cohortId_idx` ON `Student`(`cohortId`);

-- Drop the semester links (FK first, then the indexes that backed them).
ALTER TABLE `CourseOffering` DROP FOREIGN KEY `CourseOffering_semesterId_fkey`;
ALTER TABLE `CourseOffering` DROP INDEX `CourseOffering_courseId_semesterId_key`;
ALTER TABLE `CourseOffering` DROP INDEX `CourseOffering_semesterId_idx`;
ALTER TABLE `CourseOffering` DROP COLUMN `semesterId`;
ALTER TABLE `CourseOffering` MODIFY `cohortId` VARCHAR(191) NOT NULL;

ALTER TABLE `Cohort` DROP COLUMN `legacySemesterId`;
ALTER TABLE `Cohort` ADD CONSTRAINT `Cohort_programmeId_fkey` FOREIGN KEY (`programmeId`) REFERENCES `Programme`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `CourseOffering` ADD CONSTRAINT `CourseOffering_cohortId_fkey` FOREIGN KEY (`cohortId`) REFERENCES `Cohort`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Student` ADD CONSTRAINT `Student_cohortId_fkey` FOREIGN KEY (`cohortId`) REFERENCES `Cohort`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

DROP TABLE `Semester`;
DROP TABLE `AcademicYear`;
ALTER TABLE `Programme` DROP COLUMN `durationSemesters`;
