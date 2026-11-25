-- Official 2026 transcripts print A+ (distinction), B+ (credit), B (pass), F (fail).
-- Order matters: move the old credit letter first so "A" is not confused with a distinction.
UPDATE `GradingBand` SET `letter` = 'B+' WHERE `letter` = 'A' AND `minScore` = 90 AND `maxScore` = 95;
UPDATE `GradingBand` SET `letter` = 'A+' WHERE `letter` = 'A*' AND `minScore` = 96;
UPDATE `Result` SET `letterGrade` = 'B+' WHERE `letterGrade` = 'A' AND `totalScore` >= 90 AND `totalScore` < 96;
UPDATE `Result` SET `letterGrade` = 'A+' WHERE `letterGrade` = 'A*';
