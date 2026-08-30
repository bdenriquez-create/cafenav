export const defaultCafeImages: Record<string, string> = {
  '250 Cafe': '/images/250-general-lim-street.jpg',
  'Grind. Coffee': '/images/grind-real.jpg',
  'Usual Coffee': '/images/usual-real.jpg',
  "Bo's Coffee": '/images/bos-real.jpg',
  'Brew Co.': '/images/brewco.jpg',
  'The Elements': '/images/elements.jpg',
  'Psalm': '/images/psalm.jpg',
};

export function getCafeImageUrl(cafe?: { name?: string | null; image_url?: string | null } | null): string {
  if (!cafe) return '/images/250-general-lim-street.jpg';

  // Check if cafe name matches known defaults first if image_url is missing or invalid
  const name = cafe.name || '';
  if (name.includes('250')) {
    // If it's 250 Cafe and image_url is invalid or default placeholder, use the dedicated 250 Cafe image
    if (!cafe.image_url || cafe.image_url === '/images/250-general-lim-street.jpg' || cafe.image_url === '/images/home-bg.jpg' || cafe.image_url.trim() === '' || cafe.image_url.match(/^[0-9.,\s-]+$/)) {
      return '/images/250-general-lim-street.jpg';
    }
  }

  if (cafe.image_url && typeof cafe.image_url === 'string') {
    const trimmed = cafe.image_url.trim();
    // Ensure it's not raw coordinates mistakenly stored in image_url
    if (trimmed && !trimmed.match(/^[0-9.,\s-]+$/) && (trimmed.startsWith('/') || trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:'))) {
      return trimmed;
    }
  }

  // Fallback to cafe name mapping
  if (name && defaultCafeImages[name]) {
    return defaultCafeImages[name];
  }

  for (const [key, val] of Object.entries(defaultCafeImages)) {
    if (name.toLowerCase().includes(key.toLowerCase())) {
      return val;
    }
  }

  return '/images/brewco.jpg';
}

export function formatCafeLocation(location?: string | null): string {
  if (!location) return 'Poblacion, Calamba';
  const trimmed = location.trim();
  // If it's lat,lng coordinates like 14.21173158674652,121.16625219583511
  if (trimmed.match(/^[0-9.,\s-]+$/) && trimmed.includes(',')) {
    return 'Poblacion, Calamba';
  }
  return trimmed;
}

