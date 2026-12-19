-- Reference data: vehicle makes sold in India with the spellings seen in
-- OKMechanic, and general insurers that write motor policies.
-- Claim emails and portal details are left blank until confirmed per insurer.

create temporary table _makes (name text, aliases text[]);
insert into _makes (name, aliases) values
    ('Maruti Suzuki', array['MARUTI SUZUKI', 'MARUTI', 'MARUTHI', 'MARUTI SUZUKI INDIA', 'SUZUKI']),
    ('Hyundai',       array['HYUNDAI', 'HUNDAI', 'HYUNDAI MOTOR']),
    ('Tata',          array['TATA', 'TATA MOTORS']),
    ('Honda',         array['HONDA']),
    ('Renault',       array['RENAULT']),
    ('Mahindra',      array['MAHINDRA', 'MAHINDRA & MAHINDRA', 'M&M']),
    ('Volkswagen',    array['VOLKSWAGEN', 'VW', 'VOLKSWAGON']),
    ('Toyota',        array['TOYOTA']),
    ('Ford',          array['FORD']),
    ('Nissan',        array['NISSAN']),
    ('Skoda',         array['SKODA']),
    ('Chevrolet',     array['CHEVROLET', 'CHEVERLOT', 'CHEVERLET', 'CHEVEROLET', 'CHEVY']),
    ('Datsun',        array['DATSUN']),
    ('Kia',           array['KIA']),
    ('BMW',           array['BMW']),
    ('Fiat',          array['FIAT']),
    ('Mercedes-Benz', array['MERCEDES-BENZ', 'MERCEDES', 'MERCEDES BENZ', 'BENZ']),
    ('Audi',          array['AUDI']),
    ('Jeep',          array['JEEP']),
    ('MG',            array['MG', 'MG MOTOR', 'MORRIS GARAGES']),
    ('Citroen',       array['CITROEN']),
    ('Mitsubishi',    array['MITSUBISHI']),
    ('Force',         array['FORCE', 'FORCE MOTORS']),
    ('Volvo',         array['VOLVO']),
    ('Land Rover',    array['LAND ROVER', 'LANDROVER', 'RANGE ROVER']),
    ('Jaguar',        array['JAGUAR']),
    ('Isuzu',         array['ISUZU']),
    ('Lexus',         array['LEXUS']),
    ('Porsche',       array['PORSCHE']),
    ('Mini',          array['MINI']),
    ('BYD',           array['BYD']),
    ('Premier',       array['PREMIER']),
    ('Hindustan Motors', array['HINDUSTAN MOTORS', 'HM', 'AMBASSADOR']);

insert into public.vehicle_makes (name)
select name from _makes
on conflict (name) do nothing;

insert into public.vehicle_make_aliases (alias, make_id)
select a, m.id
from _makes mk
join public.vehicle_makes m on m.name = mk.name
cross join lateral unnest(mk.aliases || array[upper(mk.name)]) a
on conflict (alias) do nothing;

create temporary table _insurers (name text, short_name text, aliases text[]);
insert into _insurers (name, short_name, aliases) values
    ('The New India Assurance Co. Ltd.',        'New India',      array['NEW INDIA', 'NEW INDIA ASSURANCE', 'NEW INDIA ASSURANCE CO', 'NIA', 'THE NEW INDIA ASSURANCE']),
    ('United India Insurance Co. Ltd.',         'United India',   array['UNITED INDIA', 'UIIC', 'UNITED INDIA INSURANCE']),
    ('National Insurance Co. Ltd.',             'National',       array['NATIONAL', 'NATIONAL INSURANCE', 'NICL']),
    ('The Oriental Insurance Co. Ltd.',         'Oriental',       array['ORIENTAL', 'ORIENTAL INSURANCE', 'OICL']),
    ('ICICI Lombard General Insurance Co. Ltd.','ICICI Lombard',  array['ICICI', 'ICICI LOMBARD']),
    ('HDFC ERGO General Insurance Co. Ltd.',    'HDFC ERGO',      array['HDFC', 'HDFC ERGO', 'HDFC ERGO GENERAL']),
    ('Bajaj General Insurance Ltd.',            'Bajaj General',  array['BAJAJ', 'BAJAJ ALLIANZ', 'BAJAJ GENERAL', 'BAJAJ ALLIANZ GENERAL']),
    ('Tata AIG General Insurance Co. Ltd.',     'Tata AIG',       array['TATA AIG', 'TATAAIG']),
    ('Reliance General Insurance Co. Ltd.',     'Reliance General', array['RELIANCE', 'RELIANCE GENERAL']),
    ('IFFCO Tokio General Insurance Co. Ltd.',  'IFFCO Tokio',    array['IFFCO', 'IFFCO TOKIO', 'IFFCO TOKYO']),
    ('SBI General Insurance Co. Ltd.',          'SBI General',    array['SBI', 'SBI GENERAL']),
    ('Cholamandalam MS General Insurance Co. Ltd.', 'Chola MS',   array['CHOLA', 'CHOLAMANDALAM', 'CHOLA MS', 'CHOLAMANDALAM MS']),
    ('Royal Sundaram General Insurance Co. Ltd.', 'Royal Sundaram', array['ROYAL SUNDARAM', 'ROYAL SUNDARAM ALLIANCE']),
    ('Generali Central Insurance Co. Ltd.',     'Generali Central', array['FUTURE GENERALI', 'GENERALI CENTRAL', 'FUTURE GENERALI INDIA']),
    ('Universal Sompo General Insurance Co. Ltd.', 'Universal Sompo', array['UNIVERSAL SOMPO', 'SOMPO']),
    ('Zurich Kotak General Insurance Co. Ltd.', 'Zurich Kotak',   array['KOTAK', 'KOTAK GENERAL', 'ZURICH KOTAK', 'KOTAK MAHINDRA GENERAL']),
    ('Liberty General Insurance Ltd.',          'Liberty',        array['LIBERTY', 'LIBERTY GENERAL', 'LIBERTY VIDEOCON']),
    ('Shriram General Insurance Co. Ltd.',      'Shriram',        array['SHRIRAM', 'SHRIRAM GENERAL']),
    ('Magma General Insurance Ltd.',            'Magma',          array['MAGMA', 'MAGMA HDI', 'MAGMA GENERAL']),
    ('Go Digit General Insurance Ltd.',         'Digit',          array['DIGIT', 'GO DIGIT', 'GODIGIT']),
    ('Acko General Insurance Ltd.',             'Acko',           array['ACKO']),
    ('Navi General Insurance Ltd.',             'Navi',           array['NAVI', 'NAVI GENERAL']),
    ('Zuno General Insurance Ltd.',             'Zuno',           array['ZUNO', 'EDELWEISS', 'EDELWEISS GENERAL']),
    ('Raheja QBE General Insurance Co. Ltd.',   'Raheja QBE',     array['RAHEJA', 'RAHEJA QBE']);

insert into public.insurers (name, short_name)
select name, short_name from _insurers
on conflict (name) do nothing;

insert into public.insurer_aliases (alias, insurer_id)
select a, i.id
from _insurers x
join public.insurers i on i.name = x.name
cross join lateral unnest(x.aliases || array[upper(x.name), upper(x.short_name)]) a
on conflict (alias) do nothing;

drop table _makes;
drop table _insurers;
