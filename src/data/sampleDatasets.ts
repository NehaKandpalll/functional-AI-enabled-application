export interface BuiltInSampleDataset {
  id: string;
  label: string;
  fileName: string;
  summaryHint: string;
  csvContent: string;
}

export const BUILT_IN_SAMPLES: BuiltInSampleDataset[] = [
  {
    id: 'retail-orders',
    label: 'Retail Orders & Returns',
    fileName: 'retail_orders_sample.csv',
    summaryHint: '36 orders · Dates, revenue, discounts, customer contact & return status',
    csvContent: `order_id,order_date,customer_name,customer_email,segment,region,product_category,unit_price,quantity,discount_pct,shipping_cost,order_total,returned
ORD-1001,2025-01-04,Maya Lin,maya.lin@example.com,Consumer,West,Electronics,249.00,1,0.00,14.50,263.50,No
ORD-1002,2025-01-06,Daniel Brooks,d.brooks@example.com,Corporate,East,Office Supplies,42.50,5,0.10,9.00,200.25,No
ORD-1003,2025-01-09,Priya Nair,priya.nair@example.com,Home Office,South,Furniture,480.00,1,0.15,35.00,443.00,Yes
ORD-1004,2025-01-12,Lucas Meyer,lucas.meyer@example.com,Consumer,Midwest,Apparel,65.00,3,0.05,8.00,193.25,No
ORD-1005,2025-01-15,Hannah Ortiz,h.ortiz@example.com,Corporate,West,Electronics,899.00,2,0.20,25.00,1463.40,No
ORD-1006,2025-01-19,Ethan Cole,ethan.cole@example.com,Consumer,East,Home & Kitchen,115.00,2,0.00,12.00,242.00,No
ORD-1007,2025-01-23,Sofia Alvarez,sofia.alvarez@example.com,Home Office,South,Office Supplies,28.00,8,0.10,7.50,209.10,No
ORD-1008,2025-01-27,Noah Patel,noah.patel@example.com,Consumer,West,Furniture,620.00,1,0.25,42.00,507.00,Yes
ORD-1009,2025-02-02,Chloe Kim,chloe.kim@example.com,Corporate,East,Electronics,340.00,3,0.10,18.00,936.00,No
ORD-1010,2025-02-05,Liam Foster,liam.foster@example.com,Consumer,Midwest,Apparel,54.00,2,0.00,6.50,114.50,No
ORD-1011,2025-02-08,Amara Okafor,amara.o@example.com,Home Office,South,Home & Kitchen,195.00,1,0.30,15.00,151.50,Yes
ORD-1012,2025-02-11,Owen Grant,owen.grant@example.com,Consumer,West,Office Supplies,19.50,10,0.05,8.50,193.75,No
ORD-1013,2025-02-15,Grace Chen,grace.chen@example.com,Corporate,East,Furniture,1120.00,1,0.15,55.00,1007.00,No
ORD-1014,2025-02-19,Mateo Silva,mateo.silva@example.com,Consumer,South,Electronics,179.00,2,0.00,11.00,369.00,No
ORD-1015,2025-02-22,Zoe Jenkins,zoe.j@example.com,Home Office,Midwest,Apparel,88.00,4,0.20,10.00,291.60,Yes
ORD-1016,2025-02-26,Caleb Wright,caleb.w@example.com,Corporate,West,Office Supplies,64.00,6,0.10,11.50,357.10,No
ORD-1017,2025-03-03,Nora Bennett,nora.b@example.com,Consumer,East,Home & Kitchen,142.00,1,0.00,10.00,152.00,No
ORD-1018,2025-03-07,Aiden Murphy,aiden.m@example.com,Consumer,South,Furniture,540.00,2,0.25,48.00,858.00,Yes
ORD-1019,2025-03-11,Elena Novak,elena.n@example.com,Corporate,Midwest,Electronics,760.00,1,0.05,20.00,742.00,No
ORD-1020,2025-03-14,Julian Scott,julian.s@example.com,Home Office,West,Apparel,72.00,2,0.00,7.50,151.50,No
ORD-1021,2025-03-18,Tessa Ward,tessa.w@example.com,Consumer,East,Office Supplies,35.00,4,0.10,8.00,134.00,No
ORD-1022,2025-03-21,Marcus Reed,marcus.r@example.com,Corporate,South,Electronics,420.00,2,0.15,19.00,733.00,No
ORD-1023,2025-03-25,Ruby Hayes,ruby.h@example.com,Consumer,Midwest,Home & Kitchen,230.00,1,0.35,16.00,165.50,Yes
ORD-1024,2025-03-29,Isaac Morales,isaac.m@example.com,Home Office,West,Furniture,390.00,1,0.00,29.00,419.00,No
ORD-1025,2025-04-02,Clara Hughes,clara.h@example.com,Consumer,East,Apparel,49.00,5,0.10,9.00,229.50,No
ORD-1026,2025-04-06,Samir Kapoor,samir.k@example.com,Corporate,South,Electronics,1290.00,1,0.05,28.00,1253.50,No
ORD-1027,2025-04-10,Audrey Park,audrey.p@example.com,Consumer,Midwest,Office Supplies,24.00,7,0.00,7.00,175.00,No
ORD-1028,2025-04-14,Leo Turner,leo.t@example.com,Home Office,West,Home & Kitchen,165.00,2,0.20,14.00,278.00,Yes
ORD-1029,2025-04-18,Naomi Cruz,naomi.c@example.com,Corporate,East,Furniture,830.00,1,0.10,45.00,792.00,No
ORD-1030,2025-04-22,Victor Cho,victor.c@example.com,Consumer,South,Electronics,210.00,1,0.00,12.00,222.00,No
ORD-1031,2025-04-26,Iris Price,iris.p@example.com,Consumer,Midwest,Apparel,95.00,3,0.25,10.00,223.75,Yes
ORD-1032,2025-04-30,Gavin Ross,gavin.r@example.com,Corporate,West,Office Supplies,58.00,9,0.10,13.00,482.80,No
ORD-1033,2025-05-04,Mila Flores,mila.f@example.com,Home Office,East,Home & Kitchen,128.00,2,0.05,11.00,254.20,No
ORD-1034,2025-05-08,Owen Grant,owen.grant@example.com,Consumer,West,Office Supplies,19.50,10,0.05,8.50,193.75,No
ORD-1035,2025-05-11,Theo Alvarez,theo.a@example.com,Consumer,South,Furniture,710.00,1,0.30,52.00,549.00,Yes
ORD-1036,2025-05-15,Claire Dunn,claire.d@example.com,Corporate,Midwest,Electronics,520.00,2,0.05,22.00,1010.00,No`,
  },
  {
    id: 'saas-accounts',
    label: 'B2B Subscription Retention',
    fileName: 'b2b_subscription_health.csv',
    summaryHint: '38 accounts · Usage, support tickets, NPS, messy missing tokens & renewal flag',
    csvContent: `account_id,plan_tier,industry_group,onboarding_days,contract_seats,weekly_active_users,support_tickets_30d,nps_score,monthly_spend,auto_renew,churned
ACC-201,Growth,FinTech,14,25,21,1,9,1250,Yes,No
ACC-202,Starter,Retail,28,10,3,6,4,320,No,Yes
ACC-203,Enterprise,Healthcare,10,120,108,2,9,6400,Yes,No
ACC-204,Starter,Education,34,12,2,7,3,380,No,Yes
ACC-205,Growth,Logistics,18,40,32,2,8,1950,Yes,No
ACC-206,Growth,Retail,22,30,11,5,5,1480,No,Yes
ACC-207,Enterprise,FinTech,9,200,186,1,10,10400,Yes,No
ACC-208,Starter,Media,NA,8,6,2,7,260,Yes,No
ACC-209,Growth,Healthcare,16,35,29,1,8,1750,Yes,No
ACC-210,Starter,Logistics,31,15,4,8,2,450,No,Yes
ACC-211,Enterprise,Manufacturing,12,150,134,2,9,7900,Yes,No
ACC-212,Growth,Education,25,28,9,5,5,1390,No,Yes
ACC-213,Starter,Retail,19,10,8,1,8,320,Yes,No
ACC-214,Enterprise,FinTech,11,180,165,0,10,9400,Yes,No
ACC-215,Growth,Media,20,45,38,2,8,2200,Yes,No
ACC-216,Starter,Healthcare,37,12,2,6,3,380,No,Yes
ACC-217,Growth,Manufacturing,15,50,43,1,9,2450,Yes,No
ACC-218,Starter,Education,24,14,11,1,7,420,Yes,No
ACC-219,Enterprise,Logistics,8,240,225,1,9,12200,Yes,No
ACC-220,Growth,FinTech,29,32,8,7,4,1580,No,Yes
ACC-221,Starter,Media,N/A,9,7,2,7,290,Yes,No
ACC-222,Growth,Retail,17,42,35,2,8,2050,Yes,No
ACC-223,Enterprise,Healthcare,13,110,97,2,9,5900,Yes,No
ACC-224,Starter,Manufacturing,33,11,3,5,4,350,No,Yes
ACC-225,Growth,Logistics,14,38,31,1,8,1890,Yes,No
ACC-226,Enterprise,Media,10,160,148,1,9,8300,Yes,No
ACC-227,Starter,FinTech,21,15,12,2,8,450,Yes,No
ACC-228,Growth,Education,27,26,10,4,6,1290,No,No
ACC-229,Starter,Retail,36,8,1,8,2,260,No,Yes
ACC-230,Enterprise,Manufacturing,11,190,174,1,10,9800,Yes,No
ACC-231,Growth,Healthcare,16,36,28,2,8,1790,Yes,No
ACC-232,Starter,Logistics,?,12,9,1,7,380,Yes,No
ACC-233,Growth,Media,26,34,12,6,5,1670,No,Yes
ACC-234,Enterprise,FinTech,9,220,204,1,10,11300,Yes,No
ACC-235,Starter,Education,20,10,8,2,7,320,Yes,No
ACC-236,Growth,Retail,15,44,37,1,9,2150,Yes,No
ACC-237,Growth,Logistics,18,40,32,2,8,1950,Yes,No
ACC-238,Starter,Healthcare,30,10,2,6,3,320,No,Yes`,
  },
];
