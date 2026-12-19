-- Universal Application & Website Launcher standing permission (separate from high-risk actions).
ALTER TABLE "UserPreference"
  ADD COLUMN IF NOT EXISTS "allowAppWebsiteLaunch" BOOLEAN NOT NULL DEFAULT true;
