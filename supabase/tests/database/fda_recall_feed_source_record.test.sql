begin;

select plan(3);

select is(
	(
		select provenance ->> 'recallAnnouncementFeedUrl'
		from public.product_data_sources
		where key = 'open-fda-food-enforcement'
	),
	'https://www.fda.gov/about-fda/contact-fda/stay-informed/rss-feeds/food-safety-recalls/rss.xml',
	'the FDA source record names the food safety recall feed the monitor reads'
);

select ok(
	(
		select not (provenance ? 'recallAnnouncementIndexUrl')
		from public.product_data_sources
		where key = 'open-fda-food-enforcement'
	),
	'the FDA source record no longer names the recall table'
);

select is(
	(
		select provenance ->> 'enforcementApiUrl'
		from public.product_data_sources
		where key = 'open-fda-food-enforcement'
	),
	'https://api.fda.gov/food/enforcement.json',
	'the FDA source record keeps the openFDA enforcement endpoint'
);

select * from finish();

rollback;
