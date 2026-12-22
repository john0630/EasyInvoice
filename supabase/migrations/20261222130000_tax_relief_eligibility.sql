-- Relief eligibility flags collected on the YA file.

ALTER TABLE tax_years
  ADD COLUMN IF NOT EXISTS breastfeeding_eligible boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS childcare_eligible boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS housing_first_home boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS housing_spa_eligible boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS housing_first_three_yas boolean NOT NULL DEFAULT false;
