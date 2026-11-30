-- Room for several schools and a sponsor address on the application form.
ALTER TABLE `Applicant`
    MODIFY `qualification` VARCHAR(600) NULL,
    MODIFY `sponsor` VARCHAR(600) NULL;
