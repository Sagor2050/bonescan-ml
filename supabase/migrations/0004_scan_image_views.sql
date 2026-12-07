-- The view a scan image shows, as the patient labels it (S7.2, #119), so the
-- model can turn to match it. Empty until the patient labels it.
--
-- The values are the views in Requirements A.7: the ones a report names (ap,
-- pa, frontal, lateral, oblique), and the plain ones offered when it names none
-- (front, side, angled). The label is the patient's, never the reader's, and it
-- never places, moves, or removes a marker (Requirements 3.2).
--
-- A scan image is still never changed otherwise: the owner may update this one
-- column and nothing else, so the file and its name stay as added (NFR4).

alter table public.scan_images
  add column view text check (
    view in ('ap', 'pa', 'frontal', 'lateral', 'oblique', 'front', 'side', 'angled')
  );

create policy "owners label their scan images" on public.scan_images
  for update to authenticated
  using (public.owns_report(report_id)) with check (public.owns_report(report_id));

grant update (view) on public.scan_images to authenticated;
