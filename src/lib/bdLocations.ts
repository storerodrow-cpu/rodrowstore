export const BD_LOCATIONS: Record<string, Record<string, string[]>> = {
  Dhaka: {
    Dhaka: ['Dhanmondi', 'Gulshan', 'Banani', 'Mirpur', 'Uttara', 'Mohammadpur', 'Motijheel', 'Badda', 'Savar', 'Keraniganj'],
    Gazipur: ['Gazipur Sadar', 'Tongi', 'Kaliakair', 'Sreepur', 'Kapasia'],
    Narayanganj: ['Narayanganj Sadar', 'Fatullah', 'Siddhirganj', 'Bandar', 'Rupganj', 'Sonargaon'],
    Tangail: ['Tangail Sadar', 'Mirzapur', 'Madhupur', 'Sakhipur'],
    Narsingdi: ['Narsingdi Sadar', 'Shibpur', 'Raipura', 'Palash'],
  },
  Chattogram: {
    Chattogram: ['Agrabad', 'Nasirabad', 'Pahartali', 'Panchlaish', 'Halishahar', 'Patenga', 'Sitakunda', 'Hathazari'],
    "Cox's Bazar": ["Cox's Bazar Sadar", 'Teknaf', 'Ukhia', 'Chakaria', 'Ramu'],
    Cumilla: ['Cumilla Sadar', 'Kotbari', 'Daudkandi', 'Laksam', 'Chandina'],
    Feni: ['Feni Sadar', 'Daganbhuiyan', 'Chhagalnaiya'],
  },
  Sylhet: {
    Sylhet: ['Sylhet Sadar', 'Zindabazar', 'Amberkhana', 'Beanibazar', 'Golapganj'],
    Moulvibazar: ['Moulvibazar Sadar', 'Sreemangal', 'Kulaura'],
    Habiganj: ['Habiganj Sadar', 'Madhabpur', 'Nabiganj'],
  },
  Rajshahi: {
    Rajshahi: ['Rajshahi Sadar', 'Boalia', 'Motihar', 'Shah Makhdum', 'Paba'],
    Bogura: ['Bogura Sadar', 'Sherpur', 'Shibganj', 'Gabtali'],
    Pabna: ['Pabna Sadar', 'Ishwardi', 'Bera'],
  },
  Khulna: {
    Khulna: ['Khulna Sadar', 'Sonadanga', 'Khalishpur', 'Daulatpur', 'Dumuria'],
    Jashore: ['Jashore Sadar', 'Benapole', 'Jhikargachha', 'Abhaynagar'],
    Kushtia: ['Kushtia Sadar', 'Kumarkhali', 'Bheramara'],
  },
  Barishal: {
    Barishal: ['Barishal Sadar', 'Kotwali', 'Babuganj', 'Bakerganj'],
    Patuakhali: ['Patuakhali Sadar', 'Kalapara', 'Galachipa'],
  },
  Rangpur: {
    Rangpur: ['Rangpur Sadar', 'Mithapukur', 'Pirganj', 'Badarganj'],
    Dinajpur: ['Dinajpur Sadar', 'Birganj', 'Parbatipur'],
  },
  Mymensingh: {
    Mymensingh: ['Mymensingh Sadar', 'Trishal', 'Valuka', 'Muktagachha'],
    Jamalpur: ['Jamalpur Sadar', 'Sarishabari', 'Melandaha'],
  },
};

export const BD_DIVISIONS = Object.keys(BD_LOCATIONS);

export function getDistrictsForDivision(division: string): string[] {
  return Object.keys(BD_LOCATIONS[division] || BD_LOCATIONS.Dhaka);
}

export function getUpazilasForDistrict(division: string, district: string): string[] {
  const div = BD_LOCATIONS[division];
  if (div && div[district]) return div[district];
  for (const d of Object.values(BD_LOCATIONS)) {
    if (d[district]) return d[district];
  }
  return ['Sadar', 'Town Area'];
}
