<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep Gemini requests server-only through the linked connector gateway; the connection key is not a provider key.
- Daily content generation uses database leases and transactional stage completion, with persisted failure pauses, to bound work and avoid duplicates.
- Google sign-in uses the managed auth helper with a public same-origin return URL, followed by validated session navigation.


## Visual system
- Liquid Glass: use the `glass`/`glass-strong`/`glass-lens` utilities in src/styles.css only on floating chrome (dock, top bar, sidebar, tab tracks, sheets); keep lists, forms, reading and charts on solid `bg-card`. Why: legibility and blur cost on mid-range phones.
- `/practice` and `/tests` only redirect to `/learn`; `/quiz` is the single question engine. Why: avoid duplicate pathways.
