-- The FDA source record names the recall feed the monitor reads.
--
-- The catalog monitor reads FDA's food safety recall RSS feed and the recall pages it
-- links, because FDA's recall table refuses hosted servers. The source record still
-- named the table, so its provenance now names the feed instead.

update public.product_data_sources
set provenance = (provenance - 'recallAnnouncementIndexUrl') || jsonb_build_object(
	'recallAnnouncementFeedUrl',
	'https://www.fda.gov/about-fda/contact-fda/stay-informed/rss-feeds/food-safety-recalls/rss.xml'
)
where key = 'open-fda-food-enforcement';
