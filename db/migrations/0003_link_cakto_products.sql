-- Vincula os IDs reais de produto e oferta criados na Cakto para os 4 planos do KAIROS Assistente
UPDATE plans
SET cakto_product_id = 'fa0f1058-780e-498c-be78-32d5ff941e2d',
    cakto_offer_id = '3ehr6pw',
    updated_at = now()
WHERE slug = 'basico';

UPDATE plans
SET cakto_product_id = 'b937e7ec-e19b-4a51-b146-606307121413',
    cakto_offer_id = 'dunf5jp',
    updated_at = now()
WHERE slug = 'essencial';

UPDATE plans
SET cakto_product_id = 'd9958827-e01a-4695-8305-c9bde64bdd40',
    cakto_offer_id = 'hcbzbko',
    updated_at = now()
WHERE slug = 'profissional';

UPDATE plans
SET cakto_product_id = '4b2c4833-0b4f-492d-b721-83684683c89d',
    cakto_offer_id = 'kckwh5u',
    updated_at = now()
WHERE slug = 'escala';
