# 🚀 API de Scraping de Cursos

API REST para realizar scraping de cursos en múltiples plataformas educativas: Udemy, Platzi, UPC y ULIMA.

## 📋 Características

- **Búsqueda unificada**: Busca en las 4 plataformas simultáneamente
- **Búsquedas individuales**: Endpoints específicos para cada plataforma
- **Límite controlado**: Máximo 10 cursos por plataforma
- **Respuesta estructurada**: JSON organizado con subtítulos claros
- **Manejo de errores**: Respuestas de error detalladas

## 🛠️ Instalación

1. **Instalar dependencias:**
```bash
npm install
```

2. **Iniciar el servidor:**
```bash
npm start
```

3. **Para desarrollo (con auto-reload):**
```bash
npm run dev
```

## 🌐 Endpoints Disponibles

### 📡 **Información General**
- `GET /` - Información de la API y documentación
- `GET /health` - Estado de la API

### 🔍 **Búsquedas**

#### **Búsqueda Unificada**
- `POST /search` - Busca en todas las plataformas

#### **Búsquedas Individuales**
- `POST /search/udemy` - Solo Udemy
- `POST /search/platzi` - Solo Platzi  
- `POST /search/upc` - Solo UPC
- `POST /search/ulima` - Solo ULIMA

## 📝 Uso con Postman

### **1. Búsqueda Unificada**

**URL:** `POST http://localhost:3000/search`

**Headers:**
```
Content-Type: application/json
```

**Body (JSON):**
```json
{
  "termino": "python"
}
```

### **2. Búsqueda Individual**

**URL:** `POST http://localhost:3000/search/udemy`

**Headers:**
```
Content-Type: application/json
```

**Body (JSON):**
```json
{
  "termino": "javascript"
}
```

## 📊 Estructura de Respuesta

### **Búsqueda Unificada**
```json
{
  "termino_busqueda": "python",
  "fecha_extraccion": "2024-01-15T10:30:00.000Z",
  "resumen": {
    "total_cursos": 40,
    "udemy_cursos": 10,
    "platzi_cursos": 10,
    "upc_cursos": 10,
    "ulima_cursos": 10
  },
  "resultados": {
    "RESULTADOS DE UDEMY": {
      "plataforma": "Udemy",
      "total_cursos": 10,
      "cursos": [...]
    },
    "RESULTADOS DE PLATZI": {
      "plataforma": "Platzi",
      "total_cursos": 10,
      "cursos": [...]
    },
    "RESULTADOS DE UPC": {
      "plataforma": "UPC",
      "total_cursos": 10,
      "cursos": [...]
    },
    "RESULTADOS DE ULIMA": {
      "plataforma": "ULIMA",
      "total_cursos": 10,
      "cursos": [...]
    }
  }
}
```

### **Búsqueda Individual**
```json
{
  "termino_busqueda": "python",
  "fecha_extraccion": "2024-01-15T10:30:00.000Z",
  "plataforma": "Udemy",
  "total_cursos": 10,
  "cursos": [...]
}
```

## 🎯 Ejemplos de Términos de Búsqueda

- `"python"`
- `"javascript"`
- `"marketing digital"`
- `"analista de datos"`
- `"desarrollo web"`
- `"machine learning"`
- `"diseño gráfico"`
- `"gestión de proyectos"`

## ⚠️ Consideraciones Importantes

1. **Tiempo de respuesta**: Las búsquedas pueden tomar 2-5 minutos debido al scraping
2. **Límite de cursos**: Máximo 10 cursos por plataforma
3. **Navegador**: Se abre un navegador Chrome para el scraping
4. **Recursos**: El proceso consume memoria y CPU significativamente

## 🔧 Configuración

### **Puerto**
Por defecto: `3000`
Cambiar: `PORT=4000 npm start`

### **Modo Headless**
Para ejecutar sin interfaz gráfica, modificar en `api.js`:
```javascript
headless: true  // Cambiar de false a true
```

## 🚨 Manejo de Errores

### **Error 400 - Bad Request**
```json
{
  "error": "El parámetro \"termino\" es requerido",
  "ejemplo": { "termino": "python" }
}
```

### **Error 500 - Internal Server Error**
```json
{
  "error": "Error interno del servidor",
  "message": "Descripción del error"
}
```

## 📱 Testing con Postman

### **Colección de Postman**
1. Crear nueva colección: "Scraping API"
2. Agregar requests para cada endpoint
3. Configurar variables de entorno:
   - `base_url`: `http://localhost:3000`
   - `termino`: `python`

### **Ejemplo de Request**
```http
POST {{base_url}}/search
Content-Type: application/json

{
  "termino": "{{termino}}"
}
```

## 🎉 ¡Listo para usar!

Una vez iniciado el servidor, puedes usar Postman para hacer pruebas de todos los endpoints. La API está lista para recibir requests y devolver datos estructurados de las plataformas educativas.
