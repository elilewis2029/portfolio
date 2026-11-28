-- Focus point per photo: where the subject sits, as fractions of the image's width and height (0–1, from the
-- top-left). Cropped views (cards, featured rows, series tiles, share images) centre their crop on it as far as
-- the image allows. Null means the centre.
-- Run in the Supabase SQL editor or via the Management API. Touches nothing outside schema `portfolio`.
alter table portfolio.media
  add column if not exists focus_x real check (focus_x between 0 and 1),
  add column if not exists focus_y real check (focus_y between 0 and 1);
notify pgrst, 'reload schema';
