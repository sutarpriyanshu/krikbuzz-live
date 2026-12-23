import type { Format, RankingKind } from './types.js';

/**
 * Copied by hand from the ICC's own page, because nobody offers the rankings as free data. They change
 * once a week, usually on Wednesday. After a change, update the date too.
 */
export const RANKINGS_AS_OF = '2026-12-23';
export const RANKINGS_URL = 'https://www.icc-cricket.com/rankings';

interface Ranking {
  isWomens: boolean;
  format: Format;
  kind: RankingKind;
  /** The first five, best first, with their rating. */
  rows: [name: string, rating: number][];
}

export const RANKINGS: Ranking[] = [
  { isWomens: false, format: 'Test', kind: 'teams', rows: [['South Africa', 125], ['Australia', 122], ['New Zealand', 106], ['India', 105], ['England', 102]] },
  { isWomens: false, format: 'ODI', kind: 'teams', rows: [['India', 116], ['New Zealand', 107], ['South Africa', 106], ['Pakistan', 104], ['Australia', 100]] },
  { isWomens: false, format: 'T20I', kind: 'teams', rows: [['England', 269], ['India', 267], ['Australia', 260], ['New Zealand', 248], ['South Africa', 244]] },
  { isWomens: false, format: 'Test', kind: 'batters', rows: [['Joe Root', 875], ['Harry Brook', 816], ['Travis Head', 803], ['Temba Bavuma', 802], ['Steve Smith', 774]] },
  { isWomens: false, format: 'ODI', kind: 'batters', rows: [['Shubman Gill', 818], ['Virat Kohli', 781], ['Daryl Mitchell', 778], ['Rohit Sharma', 770], ['Ben Duckett', 754]] },
  { isWomens: false, format: 'T20I', kind: 'batters', rows: [['Abhishek Sharma', 893], ['Sahibzada Farhan', 883], ['Ishan Kishan', 869], ['Dewald Brevis', 826], ['Mitchell Marsh', 804]] },
  { isWomens: false, format: 'Test', kind: 'bowlers', rows: [['Ollie Robinson', 877], ['Mitchell Starc', 869], ['Jasprit Bumrah', 845], ['Scott Boland', 842], ['Marco Jansen', 837]] },
  { isWomens: false, format: 'ODI', kind: 'bowlers', rows: [['Rashid Khan', 760], ['Keshav Maharaj', 651], ['Abrar Ahmed', 642], ['Shaheen Afridi', 621], ['Mitchell Santner', 610]] },
  { isWomens: false, format: 'T20I', kind: 'bowlers', rows: [['Rashid Khan', 731], ['Adil Rashid', 721], ['Abrar Ahmed', 695], ['Adam Zampa', 687], ['Nasum Ahmed', 683]] },
  { isWomens: false, format: 'Test', kind: 'allRounders', rows: [['Marco Jansen', 421], ['Ravindra Jadeja', 406], ['Wiaan Mulder', 351], ['Mehidy Hasan Miraz', 271], ['Ollie Robinson', 248]] },
  { isWomens: false, format: 'ODI', kind: 'allRounders', rows: [['Azmatullah Omarzai', 359], ['Sikandar Raza', 288], ['Mohammad Nabi', 251], ['Rashid Khan', 245], ['Mehidy Hasan Miraz', 244]] },
  { isWomens: false, format: 'T20I', kind: 'allRounders', rows: [['Sikandar Raza', 331], ['Saim Ayub', 290], ['Azmatullah Omarzai', 279], ['Roston Chase', 258], ['Dipendra Singh Airee', 255]] },
  { isWomens: true, format: 'ODI', kind: 'teams', rows: [['Australia', 165], ['India', 127], ['England', 126], ['New Zealand', 99], ['South Africa', 98]] },
  { isWomens: true, format: 'T20I', kind: 'teams', rows: [['Australia', 292], ['England', 276], ['India', 265], ['New Zealand', 249], ['South Africa', 246]] },
  { isWomens: true, format: 'ODI', kind: 'batters', rows: [['Smriti Mandhana', 761], ['Laura Wolvaardt', 747], ['Phoebe Litchfield', 742], ['Hayley Matthews', 710], ['Maddy Green', 709]] },
  { isWomens: true, format: 'T20I', kind: 'batters', rows: [['Beth Mooney', 787], ['Laura Wolvaardt', 766], ['Shafali Verma', 759], ['Smriti Mandhana', 753], ['Georgia Voll', 746]] },
  { isWomens: true, format: 'ODI', kind: 'bowlers', rows: [['Alana King', 716], ['Sophie Ecclestone', 696], ['Ashleigh Gardner', 686], ['Marizanne Kapp', 656], ['Annabel Sutherland', 647]] },
  { isWomens: true, format: 'T20I', kind: 'bowlers', rows: [['Sree Charani', 803], ['Deepti Sharma', 748], ['Sophie Ecclestone', 723], ['Charlie Dean', 722], ['Bree Illing', 714]] },
  { isWomens: true, format: 'ODI', kind: 'allRounders', rows: [['Hayley Matthews', 458], ['Ashleigh Gardner', 456], ['Annabel Sutherland', 403], ['Amelia Kerr', 377], ['Marizanne Kapp', 360]] },
  { isWomens: true, format: 'T20I', kind: 'allRounders', rows: [['Amelia Kerr', 461], ['Hayley Matthews', 453], ['Kathryn Bryce', 390], ['Deepti Sharma', 382], ['Ashleigh Gardner', 364]] },
];

/** Everyone ranked above, with the player's id at Cricsheet. */
export const RANKED_PLAYERS: Record<string, { id: string; country: string }> = {
  'Joe Root': { id: 'a343262c', country: 'England' },
  'Harry Brook': { id: '4ae1755b', country: 'England' },
  'Travis Head': { id: '12b610c2', country: 'Australia' },
  'Temba Bavuma': { id: '9ffd1ac1', country: 'South Africa' },
  'Steve Smith': { id: '30a45b23', country: 'Australia' },
  'Shubman Gill': { id: 'b4b99816', country: 'India' },
  'Virat Kohli': { id: 'ba607b88', country: 'India' },
  'Daryl Mitchell': { id: 'eade4650', country: 'New Zealand' },
  'Rohit Sharma': { id: '740742ef', country: 'India' },
  'Ben Duckett': { id: '5f26f677', country: 'England' },
  'Abhishek Sharma': { id: 'f29185a1', country: 'India' },
  'Sahibzada Farhan': { id: '1aba45cd', country: 'Pakistan' },
  'Ishan Kishan': { id: '752f7486', country: 'India' },
  'Dewald Brevis': { id: '844e79d1', country: 'South Africa' },
  'Mitchell Marsh': { id: '3d8feaf8', country: 'Australia' },
  'Ollie Robinson': { id: '0f3ee070', country: 'England' },
  'Mitchell Starc': { id: '3fb19989', country: 'Australia' },
  'Jasprit Bumrah': { id: '462411b3', country: 'India' },
  'Scott Boland': { id: 'd167edd3', country: 'Australia' },
  'Marco Jansen': { id: '81c36ee9', country: 'South Africa' },
  'Rashid Khan': { id: '5f547c8b', country: 'Afghanistan' },
  'Keshav Maharaj': { id: '0b60eb09', country: 'South Africa' },
  'Abrar Ahmed': { id: 'abb7c76c', country: 'Pakistan' },
  'Shaheen Afridi': { id: '45a7e761', country: 'Pakistan' },
  'Mitchell Santner': { id: 'e4a0deae', country: 'New Zealand' },
  'Adil Rashid': { id: '249d60c9', country: 'England' },
  'Adam Zampa': { id: '14f96089', country: 'Australia' },
  'Nasum Ahmed': { id: '37654b75', country: 'Bangladesh' },
  'Ravindra Jadeja': { id: 'fe93fd9d', country: 'India' },
  'Wiaan Mulder': { id: 'c96f6ac5', country: 'South Africa' },
  'Mehidy Hasan Miraz': { id: 'c58b0108', country: 'Bangladesh' },
  'Azmatullah Omarzai': { id: '8f6dd463', country: 'Afghanistan' },
  'Sikandar Raza': { id: '26d041c4', country: 'Zimbabwe' },
  'Mohammad Nabi': { id: '62af8546', country: 'Afghanistan' },
  'Saim Ayub': { id: '33609a8c', country: 'Pakistan' },
  'Roston Chase': { id: '3feda4fa', country: 'West Indies' },
  'Dipendra Singh Airee': { id: '1747ea18', country: 'Nepal' },
  'Smriti Mandhana': { id: '5d2eda89', country: 'India' },
  'Laura Wolvaardt': { id: 'e60f81c9', country: 'South Africa' },
  'Phoebe Litchfield': { id: '4e6ef14f', country: 'Australia' },
  'Hayley Matthews': { id: 'd32cf49a', country: 'West Indies' },
  'Maddy Green': { id: '865eae1f', country: 'New Zealand' },
  'Beth Mooney': { id: '52d1dbc8', country: 'Australia' },
  'Shafali Verma': { id: 'd8f59089', country: 'India' },
  'Georgia Voll': { id: '5c30d455', country: 'Australia' },
  'Alana King': { id: '83558266', country: 'Australia' },
  'Sophie Ecclestone': { id: 'cdb82f1c', country: 'England' },
  'Ashleigh Gardner': { id: 'bc969efb', country: 'Australia' },
  'Marizanne Kapp': { id: '63e3b6b3', country: 'South Africa' },
  'Annabel Sutherland': { id: '65d9b6b6', country: 'Australia' },
  'Sree Charani': { id: '583ce32c', country: 'India' },
  'Deepti Sharma': { id: '201fef33', country: 'India' },
  'Charlie Dean': { id: 'c6625a26', country: 'England' },
  'Bree Illing': { id: '80a0cd77', country: 'New Zealand' },
  'Amelia Kerr': { id: '7673c908', country: 'New Zealand' },
  'Kathryn Bryce': { id: 'f13d3eba', country: 'Scotland' },
};
