const es = {
  heroTitle: 'De una idea a un objeto 3D',
  heroText:
    'Escribe una idea o sube una foto. En menos de un minuto tienes un objeto 3D que puedes girar, animar, cambiar de estilo y descargar como .glb.',
  create: 'Crear un objeto',
  seeGallery: 'Ver la galería',
  viewerLabel: 'Objeto 3D de ejemplo. Arrástralo para girarlo.',
  viewerHint: 'Arrástralo: es el visor real.',
  howTitle: 'Cómo funciona',
  steps: [
    { title: 'Escribe o sube una foto', text: 'Una frase corta alcanza. También puedes partir de una imagen.' },
    { title: 'Elige uno de seis estilos', text: 'El mismo objeto cambia por completo según el estilo.' },
    { title: 'Gira, anima, publica o descarga', text: 'Míralo en el navegador, compártelo en la galería o llévate el .glb.' },
  ],
  stylesTitle: 'Seis estilos',
  styles: [
    { name: 'Suave', hint: 'Formas redondeadas y colores tranquilos.' },
    { name: 'Low poly', hint: 'Caras planas y pocas aristas.' },
    { name: 'Anime', hint: 'Colores vivos y proporciones exageradas.' },
    { name: 'Bloques', hint: 'Todo armado con cubos.' },
    { name: 'Pixel', hint: 'Cubos pequeños, como un sprite en 3D.' },
    { name: 'Arcilla', hint: 'Volúmenes blandos, como modelados a mano.' },
  ],
  galleryTitle: 'De la galería',
  galleryAll: 'Ver toda la galería',
  galleryLoading: 'Cargando modelos de la galería',
  builtTitle: 'Hecho con',
  builtText:
    'Supabase Database, Auth, Storage, Edge Functions y Realtime · Next.js · three.js · Hecho en Manta durante el Supabase Builder Day.',
  closingTitle: '¿Qué objeto vas a crear?',
}

const en: typeof es = {
  heroTitle: 'From an idea to a 3D object',
  heroText:
    'Write an idea or upload a photo. In under a minute you get a 3D object you can rotate, animate, restyle and download as .glb.',
  create: 'Create an object',
  seeGallery: 'See the gallery',
  viewerLabel: 'Sample 3D object. Drag to rotate it.',
  viewerHint: 'Drag it: this is the real viewer.',
  howTitle: 'How it works',
  steps: [
    { title: 'Write or upload a photo', text: 'A short sentence is enough. You can also start from an image.' },
    { title: 'Choose one of six styles', text: 'The same object changes completely with each style.' },
    { title: 'Rotate, animate, publish or download', text: 'View it in the browser, share it in the gallery or take the .glb.' },
  ],
  stylesTitle: 'Six styles',
  styles: [
    { name: 'Soft', hint: 'Rounded shapes and calm colours.' },
    { name: 'Low poly', hint: 'Flat faces and few edges.' },
    { name: 'Anime', hint: 'Bright colours and exaggerated proportions.' },
    { name: 'Blocks', hint: 'Everything built from cubes.' },
    { name: 'Pixel', hint: 'Small cubes, like a 3D sprite.' },
    { name: 'Clay', hint: 'Soft volumes, as if shaped by hand.' },
  ],
  galleryTitle: 'From the gallery',
  galleryAll: 'See the whole gallery',
  galleryLoading: 'Loading models from the gallery',
  builtTitle: 'Built with',
  builtText:
    'Supabase Database, Auth, Storage, Edge Functions and Realtime · Next.js · three.js · Made in Manta during Supabase Builder Day.',
  closingTitle: 'What will you create?',
}

export const messages = { es, en }
