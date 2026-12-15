/**
 * Campus radio stations. Each is a list of YouTube video IDs (official label / artist uploads)
 * streamed through the YouTube IFrame player: no audio is bundled with the game.
 * Every ID was checked as embeddable via YouTube oEmbed. If one is later removed or blocked,
 * the player skips it automatically (see ui/radio.ts), so a dead ID never stalls a station.
 */
export interface Station {
  id: string;
  name: string;
  tagline: string;
  videos: string[];
}

export const STATIONS: Station[] = [
  {
    id: 'desi',
    name: 'Desi Dhamaka',
    tagline: 'Garba, dayro and full-on desi folk',
    videos: [
      'xkR9KqFwPsA', // Char Bangdi Vadi Gadi: Kinjal Dave (Studio Saraswati)
      'NuVYL-OXx4M', // Leri Lala: Kinjal Dave (Studio Saraswati)
      '3uAVwl5WUhM', // Bend Vage Vaja Vage, DJ Jonadiyo: Kinjal Dave (Studio Saraswati)
      'PT1Nqm3dU_0', // Chote Raja: Kinjal Dave (Raghav Digital)
      'Uj3TLrwFhrQ', // Anand No Garbo: Kinjal Dave (KD Digital)
      'XN5MYcku-wQ', // Killol nonstop garba: Kinjal Dave (KD Digital)
      '35mYQ8bqp1A', // Rona Ser Ma: Geeta Rabari (Raghav Digital)
      'W3R4GufVf6E', // Bewafa Tane Dur Thi Salaam: Jignesh Kaviraj (RDC Gujarati)
      '9KYOcGDN8RY', // Hath Ma Chhe Whisky: Jignesh Kaviraj (Raghav Digital)
      'e_gFKDMb0FQ', // Madya Maa Na Ashirvad: Kajal Maheriya (RDC Gujarati)
      'of9q7UqTe6s', // Kohinoor: Gaman Santhal (official)
      'p7lxYJSTawA', // Cham Mari Godi Have Rom Khoya Se: Rakesh Barot (Jhankar Music)
      '86dQe8PCbgA', // Prem Gori Taro Kem Kari Bhulay: Vikram Thakor
      'tp4n4DY740s', // Fudadi: Jigardan Gadhavi (Jigrra)
      '0lE9Lh_vI0Q', // Rangtaali 4: Aishwarya Majmudar, Jigardan Gadhavi (Sur Sagar)
      'IhqEZMS4KQY', // Garba Medley: Osman Mir
    ],
  },
  {
    id: 'fm',
    name: 'Gujarati FM',
    tagline: 'Everyday Gujarati hits: films, Coke Studio, romance',
    videos: [
      't7wSjy9Lv-o', // Khalasi: Aditya Gadhvi x Achint (Coke Studio Bharat)
      '5U9uP6riAZM', // Laadki: Sachin-Jigar, Kirtidan Gadhvi (Coke Studio)
      '5gIpqS-Qpzw', // Vhalam Aavo Ne: Love Ni Bhavai, Jigardan Gadhavi
      'all3tYT2FJs', // Kehvu Ghanu Ghanu Che: Chhello Divas
      'bfbJqToybnA', // Vaagyo Re Dhol: Hellaro
      'Jv8KRwF1zQs', // Moti Veraana: Amit Trivedi feat. Osman Mir
      'NcFnmiDe2Qg', // Bhuli Javu Che: Sachin-Jigar
      '_N-A7PIUy2Y', // Chaand Ne Kaho: Chaal Jeevi Laiye
      'J6pDspsbIuE', // Ghanu Jeevo: Chaal Jeevi Laiye
      '9EaO9BHqDjc', // Pa Pa Pagli: Chaal Jeevi Laiye, Sonu Nigam
      'Lk-D-Bt9FIg', // Tari Madh Mithi Mithi Vaate: Jigardan Gadhavi
      'sI4TP44_ZYE', // Tame Mane Gamo Cho: Kajal Maheriya (Saregama Gujarati)
      'cuNCIchEg3U', // He Ranglo: Parthiv Gohil
      '3r8KKmWTr-c', // Odhni Odhu to Udi Udi Jaye: Gujjubhai Most Wanted
      'BgacpnlPpmo', // Preet Janmo Janamni Bhulashe Nahi: title track
      'w3OmUdpewOw', // Mor Bani Thanghat Kare: Aditya Gadhvi
    ],
  },
];
