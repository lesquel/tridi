-- Sixth style: arcilla (clay), all parts fused into one mesh by the viewer.
alter table public.models drop constraint models_style_check;
alter table public.models add constraint models_style_check
  check (style in ('suave', 'lowpoly', 'anime', 'bloques', 'pixel', 'arcilla'));
