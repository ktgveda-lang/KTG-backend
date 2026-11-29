'use strict';

require('module-alias/register');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env'), quiet: true });

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Product = require('../models/Product');
const Lead = require('../models/Lead');

const PRODUCTS = [
  {
    name: 'Jamun Beej Churna',
    slug: 'jamun-beej-churna',
    description:
      'Pure sun-dried Jamun seed (Syzygium cumini) churna formulated to support healthy blood glucose metabolism, insulin sensitivity, and digestive balance naturally.',
    ingredientsTitle: 'Key Ayurvedic Seeds & Herbs',
    ingredientCards: [
      {
        title: 'Jamun Beej (Syzygium cumini)',
        text: 'Rich in jamboline and jambosine to help regulate blood sugar conversion.',
        icon: 'seed',
      },
      {
        title: 'Gudmar Patra',
        text: 'Supports healthy pancreatic function and reduces sugar cravings.',
        icon: 'leaf',
      },
    ],
    howToUse: [
      'Take 1 teaspoon (approx. 5g) twice daily with lukewarm water 30 minutes before meals, or as directed by an Ayurvedic physician.',
    ],
    price: 399,
    compareAtPrice: 499,
    discountType: 'flat',
    discountValue: 50,
    sku: 'KTG-CHU-001',
    stock: 120,
    category: 'Diabetes & Sugar Care',
    brand: 'KTG Veda',
    productType: 'Ayurvedic Churna',
    tags: ['diabetes', 'churna', 'jamun-beej', 'sugar-care', 'ayurvedic'],
    countryOfOrigin: 'India',
    weight: 200,
    weightUnit: 'g',
    status: 'active',
    featured: true,
    seo: {
      metaTitle: 'Jamun Beej Churna for Diabetes & Sugar Care | KTG Veda',
      metaDescription:
        '100% pure Ayurvedic Jamun Beej Churna crafted from natural seeds to support healthy blood sugar levels in India.',
      metaKeywords: ['jamun beej churna', 'diabetes ayurvedic medicine', 'ktg veda'],
    },
  },
  {
    name: 'Karela Methi Beej Churna',
    slug: 'karela-methi-beej-churna',
    description:
      'Traditional Ayurvedic blend of Karela (Bitter Gourd) seeds, Methi (Fenugreek) seeds, and Vijaysar bark to support daily glycemic control and metabolic wellness.',
    ingredientsTitle: 'Key Ayurvedic Seeds & Herbs',
    ingredientCards: [
      {
        title: 'Methi Beej (Fenugreek Seeds)',
        text: 'High soluble fiber slows carbohydrate absorption and supports post-meal glucose balance.',
        icon: 'seed',
      },
      {
        title: 'Karela Beej (Bitter Gourd Seeds)',
        text: 'Contains charantin and polypeptide-p to support natural glucose utilization.',
        icon: 'leaf',
      },
      {
        title: 'Vijaysar & Amla',
        text: 'Supports metabolic health, liver function, and antioxidant protection.',
        icon: 'herb',
      },
    ],
    howToUse: [
      'Mix 1 teaspoon (approx. 5g) in a glass of lukewarm water every morning on an empty stomach and before dinner.',
    ],
    price: 449,
    compareAtPrice: 549,
    discountType: 'flat',
    discountValue: 50,
    sku: 'KTG-CHU-002',
    stock: 95,
    category: 'Diabetes & Sugar Care',
    brand: 'KTG Veda',
    productType: 'Ayurvedic Churna',
    tags: ['diabetes', 'churna', 'karela', 'methi-beej', 'blood-sugar'],
    countryOfOrigin: 'India',
    weight: 200,
    weightUnit: 'g',
    status: 'active',
    featured: true,
    seo: {
      metaTitle: 'Karela Methi Beej Churna for Blood Sugar Balance | KTG Veda',
      metaDescription:
        'Ayurvedic Karela and Methi seed churna formulated to support healthy blood sugar and metabolic balance.',
      metaKeywords: ['karela methi churna', 'sugar control churna', 'ktg veda'],
    },
  },
];

const LEADS = [
  {
    leadCode: 'LD-1001',
    fullname: 'Rajesh Sharma',
    mobile: '9829011223',
    email: 'rajesh.sharma@example.in',
    address: '42, Vaishali Nagar',
    city: 'Jaipur',
    state: 'Rajasthan',
    postalCode: '302021',
    interestedProduct: 'Jamun Beej Churna',
    source: 'Website Enquiry',
    status: 'New',
    notes: 'Enquired about 200g pack dosage for fasting sugar 165 mg/dL.',
  },
  {
    leadCode: 'LD-1002',
    fullname: 'Sunita Patel',
    mobile: '9898123456',
    email: 'sunita.patel@example.in',
    address: '15, Satellite Road',
    city: 'Ahmedabad',
    state: 'Gujarat',
    postalCode: '380015',
    interestedProduct: 'Karela Methi Beej Churna',
    source: 'WhatsApp',
    status: 'Contacted',
    notes: 'Asked for COD availability in Ahmedabad.',
  },
  {
    leadCode: 'LD-1003',
    fullname: 'Amitabh Kulkarni',
    mobile: '9765432109',
    email: 'amitabh.k@example.in',
    address: 'B-12, Kothrud',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411038',
    interestedProduct: 'Jamun Beej Churna',
    source: 'Google Ads',
    status: 'Interested',
    notes: 'Interested in 3-month combo pack for parents.',
  },
  {
    leadCode: 'LD-1004',
    fullname: 'Priya Verma',
    mobile: '9910234567',
    email: 'priya.verma@example.in',
    address: '204, Gomti Nagar',
    city: 'Lucknow',
    state: 'Uttar Pradesh',
    postalCode: '226010',
    interestedProduct: 'Karela Methi Beej Churna',
    source: 'Instagram',
    status: 'Follow-up Required',
    notes: 'Requested callback tomorrow after 5 PM IST.',
  },
  {
    leadCode: 'LD-1005',
    fullname: 'Vikram Singh Rathore',
    mobile: '9425011998',
    email: 'vikram.rathore@example.in',
    address: '78, Vijay Nagar',
    city: 'Indore',
    state: 'Madhya Pradesh',
    postalCode: '452010',
    interestedProduct: 'Jamun Beej Churna',
    source: 'Facebook Ads',
    status: 'New',
    notes: 'Looking for pure seed churna without added preservatives.',
  },
  {
    leadCode: 'LD-1006',
    fullname: 'Meenakshi Iyer',
    mobile: '9845098765',
    email: 'meenakshi.iyer@example.in',
    address: '18, Indiranagar 2nd Stage',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560038',
    interestedProduct: 'Karela Methi Beej Churna',
    source: 'Website Enquiry',
    status: 'Converted',
    notes: 'Ordered 2 packs via website.',
  },
  {
    leadCode: 'LD-1007',
    fullname: 'Harpreet Singh Gill',
    mobile: '9814055443',
    email: 'harpreet.gill@example.in',
    address: 'House 312, Sector 22-B',
    city: 'Chandigarh',
    state: 'Chandigarh',
    postalCode: '160022',
    interestedProduct: 'Jamun Beej Churna',
    source: 'Referral',
    status: 'Contacted',
    notes: 'Referred by existing customer; wants dosage chart.',
  },
  {
    leadCode: 'LD-1008',
    fullname: 'Neha Deshmukh',
    mobile: '9820177889',
    email: 'neha.deshmukh@example.in',
    address: '702, Dadar West',
    city: 'Mumbai',
    state: 'Maharashtra',
    postalCode: '400028',
    interestedProduct: 'Karela Methi Beej Churna',
    source: 'WhatsApp',
    status: 'Interested',
    notes: 'Asked about ingredients and lab test certificate.',
  },
  {
    leadCode: 'LD-1009',
    fullname: 'Suresh Agarwal',
    mobile: '9811233445',
    email: 'suresh.agarwal@example.in',
    address: 'C-45, Rohini Sector 9',
    city: 'New Delhi',
    state: 'Delhi',
    postalCode: '110085',
    interestedProduct: 'Jamun Beej Churna',
    source: 'Google Ads',
    status: 'Follow-up Required',
    notes: 'Wants to consult Ayurvedic doctor before ordering.',
  },
  {
    leadCode: 'LD-1010',
    fullname: 'Kavita Nair',
    mobile: '9447066778',
    email: 'kavita.nair@example.in',
    address: '11, Panampilly Nagar',
    city: 'Kochi',
    state: 'Kerala',
    postalCode: '682036',
    interestedProduct: 'Karela Methi Beej Churna',
    source: 'Website Enquiry',
    status: 'New',
    notes: 'Enquired about delivery timeline to Kochi.',
  },
];

async function run() {
  await connectDB();

  let productsCreated = 0;
  for (const item of PRODUCTS) {
    const existing = await Product.findOne({ slug: item.slug });
    if (!existing) {
      await Product.create(item);
      productsCreated += 1;
    }
  }

  let leadsCreated = 0;
  for (const item of LEADS) {
    const existing = await Lead.findOne({ mobile: item.mobile });
    if (!existing) {
      await Lead.create(item);
      leadsCreated += 1;
    }
  }

  const totalProducts = await Product.countDocuments();
  const totalLeads = await Lead.countDocuments();
  console.log(
    `Seed complete: +${productsCreated} products (total ${totalProducts}), +${leadsCreated} leads (total ${totalLeads})`,
  );
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
