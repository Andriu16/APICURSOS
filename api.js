const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const puppeteer = require('puppeteer');
const axios = require('axios');
const cheerio = require('cheerio');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Función auxiliar para sleep
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Función auxiliar para auto scroll
async function autoScroll(page) {
  await page.evaluate(async () => {
    await new Promise(resolve => {
      let totalHeight = 0;
      const distance = 600;
      const timer = setInterval(() => {
        const { scrollHeight } = document.body;
        window.scrollBy(0, distance);
        totalHeight += distance;
        if (totalHeight >= scrollHeight - window.innerHeight) {
          clearInterval(timer);
          resolve();
        }
      }, 300);
    });
  });
}

// Función para buscar en Udemy
async function buscarEnUdemy(terminoBusqueda, browser) {
  console.log(`🔍 Iniciando búsqueda en Udemy para: "${terminoBusqueda}"`);
  
  try {
    const page = await browser.newPage();
    
    await page.setViewport({ width: 1366, height: 768 });
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    
    await page.setExtraHTTPHeaders({
      'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
      'Accept-Encoding': 'gzip, deflate, br',
      'DNT': '1',
      'Connection': 'keep-alive',
      'Upgrade-Insecure-Requests': '1',
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'none'
    });

    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, 'webdriver', {
        get: () => undefined,
      });
    });

    // Construir URL de búsqueda
    const terminoCodificado = encodeURIComponent(terminoBusqueda.trim());
    const searchUrl = `https://www.udemy.com/courses/search/?src=ukw&q=${terminoCodificado}`;
    
    console.log(`🔗 URL de búsqueda Udemy: ${searchUrl}`);
    
    await page.goto(searchUrl, { 
      waitUntil: 'networkidle0', 
      timeout: 60000 
    });

    await sleep(8000);

    // Obtener enlaces de cursos
    const cursoLinks = await page.evaluate(() => {
      const links = [];
      const titleSelectors = [
        '[data-purpose="course-title"]',
        '.course-card--course-title',
        '.ud-heading-md a',
        '.course-card__title a',
        'h3 a[href*="/course/"]',
        '.course-title a'
      ];
      
      for (const selector of titleSelectors) {
        const elements = document.querySelectorAll(selector);
        if (elements.length > 0) {
          elements.forEach(el => {
            if (el.href && el.href.includes('/course/')) {
              links.push(el.href);
            }
          });
          break;
        }
      }
      
      return links.slice(0, 10); // Solo los primeros 10 cursos
    });

    console.log(`🔗 Encontrados ${cursoLinks.length} cursos en Udemy`);

    if (cursoLinks.length === 0) {
      console.log('❌ No se encontraron cursos en Udemy');
      await page.close();
      return [];
    }

    const cursosUdemy = [];

    // Procesar cada curso de Udemy
    for (let i = 0; i < cursoLinks.length; i++) {
      const cursoUrl = cursoLinks[i];
      console.log(`📚 Procesando curso Udemy ${i + 1}/${cursoLinks.length}...`);
      
      try {
        await page.goto(cursoUrl, { 
          waitUntil: 'networkidle0', 
          timeout: 60000 
        });

        await sleep(3000);

        // Extraer datos del curso
        const cursoData = await page.evaluate(() => {
          const data = {};
          
          // 1. Imagen del curso
          try {
            const imagenElement = document.querySelector('.intro-asset--img-aspect--3gluH img');
            data.imagen = imagenElement ? imagenElement.src : 'No encontrada';
          } catch (e) {
            data.imagen = 'Error al extraer imagen';
          }
          
          // 2. Nombre del curso
          try {
            const nombreElement = document.querySelector('.ud-heading-xxl.clp-lead__title.clp-lead__title--small');
            data.nombre = nombreElement ? nombreElement.textContent.trim() : 'No encontrado';
          } catch (e) {
            data.nombre = 'Error al extraer nombre';
          }
          
          // 3. Descripción
          try {
            const descripcionElement = document.querySelector('.ud-text-lg.clp-lead__headline');
            data.descripcion = descripcionElement ? descripcionElement.textContent.trim() : 'No encontrada';
          } catch (e) {
            data.descripcion = 'Error al extraer descripción';
          }
          
          // 4. Creadores/Instructores
          try {
            const instructoresElements = document.querySelectorAll('.instructor-links--names--fJWai');
            data.creadores = Array.from(instructoresElements).map(el => el.textContent.trim()).join(', ');
            if (!data.creadores) {
              const altInstructores = document.querySelectorAll('[data-purpose="instructor-name"]');
              data.creadores = Array.from(altInstructores).map(el => el.textContent.trim()).join(', ');
            }
            if (!data.creadores) {
              data.creadores = 'No encontrados';
            }
          } catch (e) {
            data.creadores = 'Error al extraer creadores';
          }
          
          // 5. Rating
          try {
            const ratingElement = document.querySelector('.subs-diff-module--ratings--o0ZEm');
            if (ratingElement) {
              let ratingText = ratingElement.textContent.trim();
              const ratingMatch = ratingText.match(/(\d+,\d+)/);
              data.rating = ratingMatch ? ratingMatch[1] : ratingText;
            } else {
              data.rating = 'No encontrado';
            }
          } catch (e) {
            data.rating = 'Error al extraer rating';
          }
          
          // 6. Número de estudiantes
          try {
            const lectoresElement = document.querySelector('.subs-diff-module--num-learners--gXquz');
            if (lectoresElement) {
              let lectoresText = lectoresElement.textContent.trim();
              const lectoresMatch = lectoresText.match(/(\d+\.?\d*)/);
              data.lectores = lectoresMatch ? lectoresMatch[1] : lectoresText;
            } else {
              data.lectores = 'No encontrado';
            }
          } catch (e) {
            data.lectores = 'Error al extraer lectores';
          }
          
          // 7. Precio
          try {
            const precioElement = document.querySelector('.base-price-text-module--price-part---xQlz.ud-clp-discount-price.ud-heading-xl');
            
            if (precioElement) {
              let precioText = precioElement.textContent.trim();
              const precioMatch = precioText.match(/(\d+,\d+)/);
              data.precio_actual = precioMatch ? precioMatch[1] : precioText;
              
              const precioOriginalElement = document.querySelector('[data-purpose="original-price"], [data-purpose="list-price"]');
              data.precio_original = precioOriginalElement ? precioOriginalElement.textContent.trim() : 'Sin descuento visible';
              
              const descuentoElement = document.querySelector('[data-purpose="discount-percentage"]');
              data.porcentaje_descuento = descuentoElement ? descuentoElement.textContent.trim() : 'Sin descuento visible';
              
            } else {
              const precioContainer = document.querySelector('.base-price-text-module--container--Sfv-5.ud-clp-price-text');
              if (precioContainer) {
                let precioText = precioContainer.textContent.trim();
                const precioMatch = precioText.match(/(\d+,\d+)/);
                data.precio_actual = precioMatch ? precioMatch[1] : precioText;
                data.precio_original = 'Sin descuento visible';
                data.porcentaje_descuento = 'Sin descuento visible';
              } else {
                data.precio_actual = 'No encontrado';
                data.precio_original = 'No encontrado';
                data.porcentaje_descuento = 'No encontrado';
              }
            }
          } catch (e) {
            data.precio_actual = 'Error al extraer precio';
            data.precio_original = 'Error al extraer precio original';
            data.porcentaje_descuento = 'Error al extraer descuento';
          }
          
          // 8. Horas del curso
          try {
            const horasElement = document.querySelector('[data-purpose="video-content-length"]');
            if (horasElement) {
              let horasText = horasElement.textContent.trim();
              const horasMatch = horasText.match(/(\d+,\d+|\d+)/);
              data.horas_curso = horasMatch ? horasMatch[1] : horasText;
            } else {
              data.horas_curso = 'No encontradas';
            }
          } catch (e) {
            data.horas_curso = 'Error al extraer horas';
          }
          
          data.url_curso = window.location.href;
          data.plataforma = 'Udemy';
          
          return data;
        });

        cursosUdemy.push(cursoData);
        console.log(`✅ Curso Udemy ${i + 1} procesado: ${cursoData.nombre}`);
        
        await sleep(2000);
        
      } catch (error) {
        console.log(`❌ Error procesando curso Udemy ${i + 1}: ${error.message}`);
        cursosUdemy.push({
          url_curso: cursoUrl,
          error: error.message,
          nombre: 'Error al procesar',
          plataforma: 'Udemy'
        });
      }
    }

    await page.close();
    return cursosUdemy;

  } catch (error) {
    console.error('❌ Error en búsqueda de Udemy:', error.message);
    return [];
  }
}

// Función para buscar en Platzi
async function buscarEnPlatzi(terminoBusqueda, browser) {
  console.log(`🔍 Iniciando búsqueda en Platzi para: "${terminoBusqueda}"`);
  
  try {
    const searchUrl = `https://platzi.com/buscar/?search=${encodeURIComponent(terminoBusqueda)}`;
    console.log(`🔗 URL de búsqueda Platzi: ${searchUrl}`);
    
    const response = await axios.get(searchUrl);
    const $ = cheerio.load(response.data);

    // Extraer enlaces de cursos
    const courseLinks = [];
    $('.RecommendationCard_RecommendationCard__IQj7I').each((index, element) => {
      if ($(element).find('.Course_Course__CT22D').length > 0) {
        const link = $(element).attr('href');
        if (link) {
          courseLinks.push(link);
        }
      }
    });

    console.log(`🔗 Encontrados ${courseLinks.length} cursos en Platzi`);

    if (courseLinks.length === 0) {
      console.log('❌ No se encontraron cursos en Platzi');
      return [];
    }

    const cursosPlatzi = [];
    const limitedLinks = courseLinks.slice(0, 10); // Solo los primeros 10 cursos

    // Procesar cada curso de Platzi
    for (let i = 0; i < limitedLinks.length; i++) {
      const link = limitedLinks[i];
      console.log(`📚 Procesando curso Platzi ${i + 1}/${limitedLinks.length}...`);
      
      try {
        const fullUrl = link.startsWith('http') ? link : `https://platzi.com${link}`;
        
        // Crear una nueva página para cada curso
        const coursePage = await browser.newPage();
        await coursePage.goto(fullUrl, { waitUntil: 'networkidle2' });
        
        // Esperar a que el contenido dinámico se cargue
        await coursePage.waitForSelector('.CourseHeader_CourseHeader__Title__yhjgH', { timeout: 10000 });
        
        // Extraer todos los datos del curso
        const courseData = await coursePage.evaluate(() => {
          const data = {};
          
          // 1. Título del curso
          const titleEl = document.querySelector('.CourseHeader_CourseHeader__Title__yhjgH');
          data.nombre = titleEl ? titleEl.textContent.trim() : '';
          
          // 2. Fecha de publicación
          const dateEl = document.querySelector('.CoursePublicationDetails_CoursePublicationDetails__Date__J8dBw');
          data.fecha_publicacion = dateEl ? dateEl.textContent.trim() : '';
          
          // 3. Tags específicos del curso
          const tagElements = document.querySelectorAll('.CourseTags_CourseTags__Tag__fjkBX span');
          const allTags = Array.from(tagElements).map(el => el.textContent.trim()).filter(text => text);
          
          data.dificultad = allTags[0] || '';
          data.numero_clases = allTags[1] || '';
          data.horas_contenido = allTags[2] || '';
          data.horas_practica = allTags[3] || '';
          
          // 4. Descripción del curso
          const descEl = document.querySelector('.CourseInfo_CourseInfo__Description__7CxBv');
          data.descripcion = descEl ? descEl.textContent.trim() : '';
          
          // 5. URL de la imagen del curso
          const imgEl = document.querySelector('.ImageAction_ImageAction__Image__h1YmF');
          data.imagen = imgEl ? imgEl.src : '';
          
          data.plataforma = 'Platzi';
          
          return data;
        });
        
        // Cerrar la página del curso
        await coursePage.close();
        
        // Agregar URL
        courseData.url_curso = fullUrl;

        if (courseData.nombre) {
          cursosPlatzi.push(courseData);
          console.log(`✅ Curso Platzi ${i + 1} procesado: ${courseData.nombre}`);
        }
        
      } catch (error) {
        console.error(`❌ Error procesando curso Platzi ${i + 1}:`, error.message);
        cursosPlatzi.push({
          url_curso: link,
          error: error.message,
          nombre: 'Error al procesar',
          plataforma: 'Platzi'
        });
      }
    }

    return cursosPlatzi;

  } catch (error) {
    console.error('❌ Error en búsqueda de Platzi:', error.message);
    return [];
  }
}

// Función para buscar en UPC
async function buscarEnUPC(terminoBusqueda, browser) {
  console.log(`🔍 Iniciando búsqueda en UPC para: "${terminoBusqueda}"`);
  
  try {
    const query = encodeURIComponent(terminoBusqueda).replace(/%20/g, '+');
    const searchUrl = `https://educacioncontinua.upc.edu.pe/buscador/?q=${query}`;
    
    console.log(`🔗 URL de búsqueda UPC: ${searchUrl}`);
    
    const page = await browser.newPage();
    await page.setViewport({ width: 1366, height: 768 });
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    page.setDefaultNavigationTimeout(0);

    await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 120000 });

    try {
      await page.waitForSelector('#onetrust-accept-btn-handler, button[aria-label*="aceptar" i], button[aria-label*="accept" i]', { timeout: 5000 });
      await page.click('#onetrust-accept-btn-handler, button[aria-label*="aceptar" i], button[aria-label*="accept" i]');
      await sleep(500);
    } catch {}

    const gridSelector = '.grid.grid-cols-3.grid-flow-row.gap-4.flex-wrap';
    try {
      await page.waitForSelector(gridSelector, { timeout: 15000 });
    } catch {}

    await sleep(1500);
    await autoScroll(page);
    await sleep(1500);

    await page.waitForFunction(() => {
      const anchors = Array.from(document.querySelectorAll('a[href]'));
      const toAbs = (href) => {
        try { return new URL(href, location.origin).href; } catch { return href; }
      };
      const candidates = anchors
        .map(a => toAbs(a.getAttribute('href')))
        .filter(href => /educacioncontinua\.upc\.edu\.pe\//.test(href));
      return candidates.length > 0;
    }, { timeout: 45000, polling: 500 });

    const cardsSelector = '.w-full.border.grid.grid-rows-\\[150px_1fr\\].rounded-2xl.border-base-color-neutral-30.bg-base-color-neutral-10';
    const courseLinks = await page.evaluate(({ gridSelector, cardsSelector }) => {
      const grid = document.querySelector(gridSelector);
      if (!grid) return [];

      const links = [];
      const toAbs = (href) => {
        try { return new URL(href, window.location.origin).href; } catch { return href; }
      };
      const cards = grid.querySelectorAll(cardsSelector);
      cards.forEach(card => {
        const a = card.querySelector('a[href]');
        if (a && a.getAttribute('href')) links.push(toAbs(a.getAttribute('href')));
      });

      if (links.length === 0) {
        grid.querySelectorAll('a[href]')
          .forEach(a => {
            const href = toAbs(a.getAttribute('href'));
            if (href && /educacioncontinua\.upc\.edu\.pe\/.+/.test(href)) links.push(href);
          });
      }
      
      return Array.from(new Set(links));
    }, { gridSelector, cardsSelector });

    console.log(`🔗 Encontrados ${courseLinks.length} cursos en UPC`);

    if (courseLinks.length === 0) {
      console.log('❌ No se encontraron cursos en UPC');
      await page.close();
      return [];
    }

    const cursosUPC = [];
    const limitedLinksUPC = courseLinks.slice(0, 10); // Solo los primeros 10 cursos

    for (let i = 0; i < limitedLinksUPC.length; i++) {
      const url = limitedLinksUPC[i];
      console.log(`📚 Procesando curso UPC ${i + 1}/${limitedLinksUPC.length}...`);

      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
        await sleep(3000);

        const data = await page.evaluate(() => {
          const getText = (selectorList) => {
            for (const sel of selectorList) {
              const el = document.querySelector(sel);
              if (el && el.textContent) return el.textContent.trim();
            }
            return '';
          };
          
          const getImage = () => {
            const og = document.querySelector('meta[property="og:image"]');
            if (og && og.getAttribute('content')) return og.getAttribute('content');
            const mainImg = document.querySelector('img');
            if (mainImg && (mainImg.src || mainImg.getAttribute('src'))) return mainImg.src || mainImg.getAttribute('src');
            return '';
          };

          const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();

          const titulo = clean(getText([
            '[class*="mobiles:hidden mt-10 font-base-family-primary"][class*="text-base-font-size-44px"]',
            'h1[class*="mobiles:hidden"], h1[class*="font-base-family-primary"]',
            'h1'
          ]));

          const imagen = clean(getImage());

          const modalidad = clean(getText([
            '[class="w-[149px] mobiles:w-full flex gap-2 items-center p-2 shadow-base-shadow-subtle"]',
            '[class*="w-[149px]"][class*="shadow-base-shadow-subtle"]'
          ]));
          const certificado = clean(getText([
            '[class="w-[176px] mobiles:w-full flex gap-2 items-center p-2 shadow-base-shadow-subtle"]',
            '[class*="w-[176px]"][class*="shadow-base-shadow-subtle"]'
          ]));
          const cuotas = clean(getText([
            '[class="w-[243px] mobiles:w-full flex gap-2 items-center p-2 shadow-base-shadow-subtle"]',
            '[class*="w-[243px]"][class*="shadow-base-shadow-subtle"]'
          ]));

          const descripcion = clean(getText([
            '[class="font-base-family-secondary font-base-font-weight-regular text-base-font-size-16px leading-base-font-line-height-24px text-base-color-neutral-100 w-[552px] mobiles:w-full"]',
            '[class*="font-base-family-secondary"][class*="text-base-font-size-16px"][class*="w-[552px]"]',
            'section[id*="descripcion" i] p',
            'section[id*="descripcion" i]',
            'div[class*="descripcion" i]'
          ]));
          
          const precio_original_raw = getText([
            '[class="font-base-family-secondary font-base-font-weight-regular text-base-font-size-14px leading-base-font-line-height-26px line-through"]',
            '[class*="line-through"][class*="text-base-font-size-14px"]'
          ]);
          const precio_original = (precio_original_raw || '').replace(/[^0-9,]/g, '').trim();

          const descuento_label_raw = getText([
            '[class="font-base-family-primary text-base-font-size-14px font-base-font-weight-bold leading-base-font-line-height-18px tracking-base-font-letter-spacing-0.4px"]',
            '[class*="font-base-family-primary"][class*="font-base-font-weight-bold"][class*="text-base-font-size-14px"]'
          ]);
          const descuento_match = (descuento_label_raw || '').match(/\d+%/);
          const descuento_label = descuento_match ? descuento_match[0] : '';
          
          const precio_descuento_raw = getText([
            '[class="font-base-family-secondary font-[800] text-base-font-size-16px leading-base-font-line-height-24px tracking-[0.1px] text-right mobiles:text-left"]',
            '[class*="font-[800]"][class*="text-base-font-size-16px"]'
          ]);
          const precio_descuento = (precio_descuento_raw || '').replace(/[^0-9,]/g, '').trim();
          
          const infoListItems = document.querySelectorAll('li[class="flex mobiles:grid mobiles:grid-cols-2 mobiles:gap-0 gap-4 items-start"]');
          const spanSelector = 'span[class="font-base-family-secondary font-base-font-weight-regular text-base-font-size-16px leading-base-font-line-height-24px text-base-color-neutral-100"]';

          const fecha_inicio_raw = infoListItems[0]?.querySelector(spanSelector)?.textContent;
          const horario_raw = infoListItems[1]?.querySelector(spanSelector)?.textContent;
          const duracion_raw = infoListItems[2]?.querySelector(spanSelector)?.textContent;
          
          const fecha_inicio = clean(fecha_inicio_raw);
          const horario = clean(horario_raw);
          const duracion = clean(duracion_raw);
          
          return {
            url_curso: window.location.href,
            nombre: titulo,
            imagen,
            precio_original,
            descuento_label,
            precio_descuento,
            modalidad,
            certificado,
            cuotas,
            descripcion,
            fecha_inicio,
            horario,
            duracion,
            plataforma: 'UPC'
          };
        });

        cursosUPC.push(data);
        console.log(`✅ Curso UPC ${i + 1} procesado: ${data.nombre || '(sin título)'}`);
        await sleep(1200);
      } catch (err) {
        console.log(`❌ Error en curso UPC ${i + 1}: ${err.message}`);
        cursosUPC.push({ url_curso: url, error: err.message, plataforma: 'UPC' });
      }
    }

    await page.close();
    return cursosUPC;

  } catch (error) {
    console.error('❌ Error en búsqueda de UPC:', error.message);
    return [];
  }
}

// Función para buscar en ULIMA
async function buscarEnULIMA(terminoBusqueda, browser) {
  console.log(`🔍 Iniciando búsqueda en ULIMA para: "${terminoBusqueda}"`);
  
  try {
    const searchUrl = `https://www.ulima.edu.pe/search/node?keys=${encodeURIComponent(terminoBusqueda)}`;
    console.log(`🔗 URL de búsqueda ULIMA: ${searchUrl}`);
    
    const page = await browser.newPage();
    await page.setViewport({ width: 1366, height: 768 });
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    page.setDefaultNavigationTimeout(0);

    await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 120000 });

    // Intentar aceptar cookies si existen
    try {
      await page.waitForSelector('button[aria-label*="aceptar" i], button[aria-label*="accept" i], .agree-button', { timeout: 5000 });
      await page.click('button[aria-label*="aceptar" i], button[aria-label*="accept" i], .agree-button');
      await sleep(500);
    } catch {}

    // Esperar a la lista de resultados
    const listSelector = '.search-results.node_search-results';
    await page.waitForSelector(listSelector, { timeout: 30000 });

    // Extraer enlaces de cursos desde los <li> con <h3 class="search-result__title"> y su <a>
    const courseLinks = await page.evaluate(() => {
      const container = document.querySelector('.search-results.node_search-results');
      if (!container) return [];
      const items = Array.from(container.querySelectorAll('li'));
      const toAbs = href => { try { return new URL(href, location.origin).href; } catch { return href; } };
      const links = items.map(li => {
        const h3 = li.querySelector('h3.search-result__title');
        const a = h3 ? h3.querySelector('a[href]') : null;
        const href = a ? a.getAttribute('href') : '';
        return href ? toAbs(href) : '';
      }).filter(Boolean);
      return Array.from(new Set(links));
    });

    console.log(`🔗 Encontrados ${courseLinks.length} cursos en ULIMA`);

    if (courseLinks.length === 0) {
      console.log('❌ No se encontraron cursos en ULIMA');
      await page.close();
      return [];
    }

    const cursosULIMA = [];
    const limitedLinksULIMA = courseLinks.slice(0, 15); // Validar los primeros 15 cursos
    let cursosValidosEncontrados = 0;
    let cursosProcesados = 0;

    for (let i = 0; i < limitedLinksULIMA.length; i++) {
      const url = limitedLinksULIMA[i];
      cursosProcesados++;
      console.log(`📚 Procesando curso ULIMA ${cursosProcesados}/${limitedLinksULIMA.length}...`);

      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
        await sleep(2500);
        await autoScroll(page);
        await sleep(800);

        const data = await page.evaluate(() => {
          const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();

          const getText = (selector) => {
            const el = document.querySelector(selector);
            return clean(el ? el.textContent : '');
          };

          const getImage = () => {
            const og = document.querySelector('meta[property="og:image"]');
            if (og && og.getAttribute('content')) return og.getAttribute('content');
            const imgContainer = document.querySelector('.ulima-banner-content-item--image img, .ulima-banner-content-item--image');
            if (imgContainer) {
              if (imgContainer.tagName === 'IMG') return imgContainer.src || imgContainer.getAttribute('src') || '';
              const img = imgContainer.querySelector('img');
              if (img) return img.src || img.getAttribute('src') || '';
            }
            const main = document.querySelector('img');
            return main ? (main.src || main.getAttribute('src') || '') : '';
          };

          // TITULO
          const titulo = getText('.field.field--name-title.field--type-string.field--label-hidden');

          // IMAGEN
          const imagen = clean(getImage());

          // DESCRIPCION
          let descripcion = '';
          const descEl = document.querySelector('.text-align-justify');
          if (descEl) descripcion = clean(descEl.textContent);

          // FECHA INICIO, DURACION, MODALIDAD, PRECIO (en ese orden) - comparten clase
          const infoEls = Array.from(document.querySelectorAll('.ulima-data-step-item--subtitle'));
          const fecha_inicio = clean(infoEls[0]?.textContent || '');
          const duracion = clean(infoEls[1]?.textContent || '');
          const modalidad = clean(infoEls[2]?.textContent || '');
          const precio = clean(infoEls[3]?.textContent || '');

          return {
            url_curso: window.location.href,
            nombre: titulo,
            imagen,
            descripcion,
            fecha_inicio,
            duracion,
            modalidad,
            precio,
            plataforma: 'ULIMA'
          };
        });

        // VALIDACIÓN ESTRICTA: Solo agregar cursos que tengan duración Y modalidad
        const tieneDuracion = data.duracion && data.duracion.trim() !== '' && data.duracion !== 'No encontrado';
        const tieneModalidad = data.modalidad && data.modalidad.trim() !== '' && data.modalidad !== 'No encontrado';
        
        if (tieneDuracion && tieneModalidad) {
          cursosULIMA.push(data);
          cursosValidosEncontrados++;
          console.log(`✅ Curso ULIMA válido ${cursosValidosEncontrados} procesado: ${data.nombre || '(sin título)'}`);
        } else {
          console.log(`⚠️ Curso ULIMA ${cursosProcesados} descartado - Faltan datos requeridos (duración: ${tieneDuracion ? '✓' : '✗'}, modalidad: ${tieneModalidad ? '✓' : '✗'})`);
        }
        
        await sleep(800);
      } catch (err) {
        console.log(`❌ Error en curso ULIMA ${cursosProcesados}: ${err.message}`);
        // No agregar cursos con errores a la lista
      }
    }

    // Verificar si se encontraron cursos válidos
    if (cursosValidosEncontrados === 0) {
      console.log('❌ No se encontraron cursos válidos en ULIMA (sin duración y modalidad)');
      await page.close();
      return [];
    }

    console.log(`📊 Resumen ULIMA: ${cursosValidosEncontrados} cursos válidos de ${cursosProcesados} procesados`);

    await page.close();
    return cursosULIMA;

  } catch (error) {
    console.error('❌ Error en búsqueda de ULIMA:', error.message);
    return [];
  }
}

// Variable global para el navegador
let globalBrowser = null;

// Función para inicializar el navegador
async function initBrowser() {
  if (!globalBrowser) {
    globalBrowser = await puppeteer.launch({
      headless: false,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--no-first-run',
        '--no-zygote',
        '--disable-gpu',
        '--disable-blink-features=AutomationControlled',
        '--disable-features=VizDisplayCompositor'
      ]
    });
  }
  return globalBrowser;
}

// RUTAS DE LA API

// Ruta principal
app.get('/', (req, res) => {
  res.json({
    message: '🚀 API de Scraping de Cursos',
    version: '1.0.0',
    endpoints: {
      'GET /': 'Información de la API',
      'GET /health': 'Estado de la API',
      'POST /search': 'Búsqueda unificada en todas las plataformas',
      'POST /search/udemy': 'Búsqueda solo en Udemy',
      'POST /search/platzi': 'Búsqueda solo en Platzi',
      'POST /search/upc': 'Búsqueda solo en UPC',
      'POST /search/ulima': 'Búsqueda solo en ULIMA'
    },
    ejemplo_uso: {
      url: '/search',
      method: 'POST',
      body: {
        termino: 'python'
      }
    }
  });
});

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

// Búsqueda unificada en todas las plataformas
app.post('/search', async (req, res) => {
  try {
    const { termino } = req.body;
    
    if (!termino || !termino.trim()) {
      return res.status(400).json({
        error: 'El parámetro "termino" es requerido',
        ejemplo: { termino: 'python' }
      });
    }

    console.log(`🔍 Iniciando búsqueda unificada para: "${termino}"`);
    
    const browser = await initBrowser();
    
    // Ejecutar búsquedas en paralelo
    const [cursosUdemy, cursosPlatzi, cursosUPC, cursosULIMA] = await Promise.all([
      buscarEnUdemy(termino, browser),
      buscarEnPlatzi(termino, browser),
      buscarEnUPC(termino, browser),
      buscarEnULIMA(termino, browser)
    ]);

    const datosCompletos = {
      termino_busqueda: termino,
      fecha_extraccion: new Date().toISOString(),
      resumen: {
        total_cursos: cursosUdemy.length + cursosPlatzi.length + cursosUPC.length + cursosULIMA.length,
        udemy_cursos: cursosUdemy.length,
        platzi_cursos: cursosPlatzi.length,
        upc_cursos: cursosUPC.length,
        ulima_cursos: cursosULIMA.length
      },
      resultados: {
        "RESULTADOS DE UDEMY": {
          plataforma: "Udemy",
          total_cursos: cursosUdemy.length,
          cursos: cursosUdemy
        },
        "RESULTADOS DE PLATZI": {
          plataforma: "Platzi", 
          total_cursos: cursosPlatzi.length,
          cursos: cursosPlatzi
        },
        "RESULTADOS DE UPC": {
          plataforma: "UPC",
          total_cursos: cursosUPC.length,
          cursos: cursosUPC
        },
        "RESULTADOS DE ULIMA": {
          plataforma: "ULIMA",
          total_cursos: cursosULIMA.length,
          cursos: cursosULIMA
        }
      }
    };

    res.json(datosCompletos);

  } catch (error) {
    console.error('❌ Error en búsqueda unificada:', error.message);
    res.status(500).json({
      error: 'Error interno del servidor',
      message: error.message
    });
  }
});

// Búsqueda solo en Udemy
app.post('/search/udemy', async (req, res) => {
  try {
    const { termino } = req.body;
    
    if (!termino || !termino.trim()) {
      return res.status(400).json({
        error: 'El parámetro "termino" es requerido',
        ejemplo: { termino: 'python' }
      });
    }

    const browser = await initBrowser();
    const cursosUdemy = await buscarEnUdemy(termino, browser);

    res.json({
      termino_busqueda: termino,
      fecha_extraccion: new Date().toISOString(),
      plataforma: 'Udemy',
      total_cursos: cursosUdemy.length,
      cursos: cursosUdemy
    });

  } catch (error) {
    console.error('❌ Error en búsqueda Udemy:', error.message);
    res.status(500).json({
      error: 'Error interno del servidor',
      message: error.message
    });
  }
});

// Búsqueda solo en Platzi
app.post('/search/platzi', async (req, res) => {
  try {
    const { termino } = req.body;
    
    if (!termino || !termino.trim()) {
      return res.status(400).json({
        error: 'El parámetro "termino" es requerido',
        ejemplo: { termino: 'python' }
      });
    }

    const browser = await initBrowser();
    const cursosPlatzi = await buscarEnPlatzi(termino, browser);

    res.json({
      termino_busqueda: termino,
      fecha_extraccion: new Date().toISOString(),
      plataforma: 'Platzi',
      total_cursos: cursosPlatzi.length,
      cursos: cursosPlatzi
    });

  } catch (error) {
    console.error('❌ Error en búsqueda Platzi:', error.message);
    res.status(500).json({
      error: 'Error interno del servidor',
      message: error.message
    });
  }
});

// Búsqueda solo en UPC
app.post('/search/upc', async (req, res) => {
  try {
    const { termino } = req.body;
    
    if (!termino || !termino.trim()) {
      return res.status(400).json({
        error: 'El parámetro "termino" es requerido',
        ejemplo: { termino: 'python' }
      });
    }

    const browser = await initBrowser();
    const cursosUPC = await buscarEnUPC(termino, browser);

    res.json({
      termino_busqueda: termino,
      fecha_extraccion: new Date().toISOString(),
      plataforma: 'UPC',
      total_cursos: cursosUPC.length,
      cursos: cursosUPC
    });

  } catch (error) {
    console.error('❌ Error en búsqueda UPC:', error.message);
    res.status(500).json({
      error: 'Error interno del servidor',
      message: error.message
    });
  }
});

// Búsqueda solo en ULIMA
app.post('/search/ulima', async (req, res) => {
  try {
    const { termino } = req.body;
    
    if (!termino || !termino.trim()) {
      return res.status(400).json({
        error: 'El parámetro "termino" es requerido',
        ejemplo: { termino: 'python' }
      });
    }

    const browser = await initBrowser();
    const cursosULIMA = await buscarEnULIMA(termino, browser);

    res.json({
      termino_busqueda: termino,
      fecha_extraccion: new Date().toISOString(),
      plataforma: 'ULIMA',
      total_cursos: cursosULIMA.length,
      cursos: cursosULIMA
    });

  } catch (error) {
    console.error('❌ Error en búsqueda ULIMA:', error.message);
    res.status(500).json({
      error: 'Error interno del servidor',
      message: error.message
    });
  }
});

// Manejo de errores 404
app.use('*', (req, res) => {
  res.status(404).json({
    error: 'Endpoint no encontrado',
    message: 'Revisa la documentación en GET /'
  });
});

// Iniciar servidor
app.listen(PORT, () => {
  console.log(`🚀 Servidor API iniciado en puerto ${PORT}`);
  console.log(`📡 URL: http://localhost:${PORT}`);
  console.log(`📚 Documentación: http://localhost:${PORT}`);
  console.log(`🏥 Health check: http://localhost:${PORT}/health`);
});

// Manejo de cierre graceful
process.on('SIGINT', async () => {
  console.log('\n🛑 Cerrando servidor...');
  if (globalBrowser) {
    await globalBrowser.close();
    console.log('🔒 Navegador cerrado');
  }
  process.exit(0);
});

