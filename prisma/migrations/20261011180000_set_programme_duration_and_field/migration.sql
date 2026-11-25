-- Confirmed by the Registrar: all three programmes are ICT courses.
-- CTE and CIT run for 3 months, DIT for 6 months.
UPDATE `Programme` SET `fieldOfEducation` = 'Information and Communications Technology (ICT)', `durationMonths` = 3 WHERE `code` IN ('CTE', 'CIT');
UPDATE `Programme` SET `fieldOfEducation` = 'Information and Communications Technology (ICT)', `durationMonths` = 6 WHERE `code` = 'DIT';
