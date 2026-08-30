import { NextResponse } from 'next/server';
import { prisma } from '@/app/lib/prisma';

// One-time migration endpoint to fix cafe image_url values in the production database.
// These were previously only set in a local SQLite DB and never applied to the Supabase PostgreSQL.
export async function POST() {
  try {
    const imageMap: Record<string, string> = {
      'Grind. Coffee': '/images/grind-gmap.jpg',
      'Usual Coffee': '/images/usual-gmap.jpg',
      '250 Cafe': '/images/250cafe-gmap.jpg',
      "Bo's Coffee": '/images/bos-gmap.jpg',
    };

    const results: string[] = [];

    for (const [name, image_url] of Object.entries(imageMap)) {
      try {
        await prisma.cafes.update({
          where: { name },
          data: { image_url },
        });
        results.push(`✅ Updated ${name} → ${image_url}`);
      } catch (e: any) {
        results.push(`⚠️ Skipped ${name}: ${e.message}`);
      }
    }

    return NextResponse.json({ message: 'Image fix complete', results });
  } catch (error: any) {
    console.error('Error fixing images:', error);
    return NextResponse.json({ error: 'Failed to fix images: ' + error.message }, { status: 500 });
  }
}
