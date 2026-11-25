-- GTMI rule: a decimal of .5 or above is rounded up to the next whole mark before the grade is assigned.
UPDATE `GradingScheme` SET `roundBeforeGrade` = true, `decimalPlaces` = 0;
