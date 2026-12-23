# Evergreen Supabase setup

The site stays in local-only mode until Supabase is configured. The browser key in `supabase-config.js` is the project's public/anon key; never put a `service_role` or secret key in this file.

1. Create a Supabase project on the Free plan.
2. In the project's SQL Editor, run the complete contents of `supabase-schema.sql`.
3. In Project Settings → API, copy the Project URL and the public/anon key.
4. Put those two values in `supabase-config.js`:

   ```js
   window.EVERGREEN_SUPABASE = {
     url: "https://your-project.supabase.co",
     anonKey: "your-public-anon-key"
   };
   ```

5. Test the hosted site over HTTPS: create a tree, save its private recovery code, then open its share link in a private/incognito window and leave a gift.

## Publish with GitHub Pages

1. Create a **public** repository on GitHub Free and upload the site files to its root: `index.html`, `styles.css`, `app.js`, `tree3d.js`, and `supabase-config.js`.
2. In the repository, open Settings → Pages.
3. Under Build and deployment, choose **Deploy from a branch**, select `main` and `/(root)`, then save.
4. Wait for the Pages URL to appear, open it over HTTPS, and test tree creation and a guest gift from a private window.

GitHub Pages requires a public repository for GitHub Free accounts. The Supabase URL and public/anon key are frontend configuration, not service credentials; never add a service-role key or private recovery code to the repository.

The private recovery code is separate from the share link. Anyone with the code can manage that tree, so keep it private and save a copy. Gift notes are returned by the database only to a valid owner code on December 25 in Sri Lanka time. The owner opens gifts one at a time in the order they were left; the full sender list appears after all gifts have been opened. After the last gift is opened, the button changes to show that list directly. Completion progress is a single count saved in the owner's browser, not in the database; opening the tree on another device starts the reveal again. Public visitors can see gift-box styling, not sender names or notes. Guests can leave one gift per page visit; refreshing starts a new visit.

Gift box shape (cube, cuboid, or cylinder) is saved in the existing boolean decoration settings, so adding or choosing a gift shape does not require a Supabase schema change. Gift decorations are repeated around the box's outer sides.

Do not publish test secrets, service-role keys, or the private recovery code. The Supabase public/anon key is intended to be visible in the frontend; database access is restricted by the SQL functions and row-level security.
