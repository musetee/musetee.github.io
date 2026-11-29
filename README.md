# musetee.org

Zeyu Yang’s personal homepage. The site is plain HTML and CSS with no build or runtime dependencies.

## Edit and preview

- Edit `index.html` for biography, contact, CV, publications, projects, and personal notes. Search for `TODO` for content awaiting approval.
- Add the approved CV to the repository (for example, `cv.pdf`) and replace the placeholder with a link. `portrait.webp` is also used for link previews; if you change its dimensions or filename, update `index.html`. Only publish contact details intended for public use.
- Edit `styles.css` for typography and the light/dark palettes. The site follows the visitor’s system theme.
- Open `index.html` in your browser or run `python3 -m http.server 8000` and visit <http://localhost:8000>.

The GitHub profile README lives separately in [`musetee/musetee`](https://github.com/musetee/musetee). GitHub shows the README from a public repository named exactly after its user at the top of that user’s profile.

## Publish with GitHub Pages

1. In `musetee/musetee.github.io`, open **Settings → Pages** and select **Deploy from a branch → main → / (root)**.
2. [Verify ownership of `musetee.org`](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/verifying-your-custom-domain-for-github-pages) in the GitHub account’s Pages settings, then save `musetee.org` as the repository’s Pages custom domain. The committed `CNAME` file records it.
3. Set the following at the domain’s DNS provider. Preserve unrelated records such as mail records and remove any conflicting `A`/`AAAA` records for the apex or a conflicting `www` record.

   | Type | Name | Values (one record per value) |
   | --- | --- | --- |
   | A | `@` | `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` |
   | AAAA | `@` | `2606:50c0:8000::153`, `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153` |
   | CNAME | `www` | `musetee.github.io` |

4. Wait for the Pages DNS check and HTTPS certificate, then enable **Enforce HTTPS**. Check that `https://musetee.org/` loads and `https://www.musetee.org/` redirects to it.

See GitHub’s [custom domain instructions](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site) for current values and troubleshooting.
