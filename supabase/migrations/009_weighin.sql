-- Weekly weigh-ins: a third kind of form and check-in, next to 'checkin' and 'intake'.
alter table public.checkin_forms drop constraint if exists checkin_forms_kind_check;
alter table public.checkin_forms add constraint checkin_forms_kind_check check (kind in ('checkin', 'intake', 'weighin'));
alter table public.checkins drop constraint if exists checkins_kind_check;
alter table public.checkins add constraint checkins_kind_check check (kind in ('checkin', 'intake', 'weighin'));
