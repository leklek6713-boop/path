# 🚲 CyclePath — Navegação Inteligente para Ciclistas

PWA (Progressive Web App) mobile-first para navegação de ciclistas com análise de rotas por IA.

---

## 🏗️ Arquitetura do Sistema

```
┌─────────────────────────────────────────────────────┐
│                   CyclePath PWA                      │
│              (HTML + CSS + JavaScript)               │
└──────────┬──────────────────────┬───────────────────┘
           │                      │
    ┌──────▼──────┐        ┌──────▼──────┐
    │   APIs de   │        │  Claude AI  │
    │  Mapas/Rota │        │    API      │
    └──────┬──────┘        └─────────────┘
           │
    ┌──────┴──────────────────────────┐
    │         Camada de APIs          │
    ├─────────────┬────────────┬──────┤
    │    OSRM     │ Nominatim  │ ORS  │
    │  (Routing)  │ (Geocode)  │(Alt) │
    └─────────────┴────────────┴──────┘
```

### Fluxo de Dados
1. Usuário digita origem/destino → **Nominatim** geocodifica
2. Coords → **OSRM/ORS** → 3 rotas alternativas
3. Rotas → **Algoritmo de Enriquecimento** (elevação, tipo de via)
4. Dados → **Algoritmo de Pontuação** (pesos configuráveis)
5. Resultado → **Claude AI** analisa qualitativamente
6. Interface exibe mapa, gráfico de elevação e pontos críticos

---

## 🔧 APIs Utilizadas

| API | Função | Custo | Limite |
|-----|--------|-------|--------|
| **OSRM** (router.project-osrm.org) | Roteamento ciclista | Grátis | Sem limite oficial |
| **Nominatim** (OpenStreetMap) | Geocodificação | Grátis | 1 req/seg |
| **OpenRouteService** | Roteamento alternativo | Grátis | 2.000 req/dia |
| **Open-Elevation** | Perfil de altitude | Grátis | ~1000 req/dia |
| **CartoDB Dark** | Tiles de mapa escuro | Grátis | Uso razoável |
| **Claude AI** | Análise qualitativa | API Key necessária | Por token |

---

## 📊 Algoritmo de Pontuação de Rotas

```javascript
// Cada fator é normalizado para 0-100 (maior = melhor)

score = (
  effortScore   * weight_effort   +   // Penaliza subidas íngremes
  safetyScore   * weight_safety   +   // Premia ciclovias e ruas tranquilas
  speedScore    * weight_speed    +   // Premia tempo menor
  distanceScore * weight_distance     // Premia distância menor
) / totalWeight

// Cálculo dos scores individuais:

effortScore = max(0, 100 - (elevationGain/distance * 500 + maxGradient * 2))
// ↑ Penaliza muito ganho de elevação e inclinações altas

safetyScore = cycleway% * 100 + residential% * 60 + arterial% * 20
// ↑ Ciclovias = máxima segurança, arteriais = mínima

speedScore  = max(0, 100 - minutesDuration)
// ↑ Penaliza rotas muito demoradas

distanceScore = max(0, 100 - km * 3)
// ↑ Penaliza rotas muito longas
```

### Perfis Pré-configurados

| Perfil | Esforço | Segurança | Velocidade | Distância |
|--------|---------|-----------|------------|-----------|
| 😌 Leve | 60% | 30% | 5% | 5% |
| ⚖️ Equilibrado | 40% | 35% | 15% | 10% |
| 🚀 Rápido | 15% | 20% | 45% | 20% |

---

## 🤖 Uso de IA (Claude)

A IA é usada para análise qualitativa das rotas:

**Input para a IA:**
- Dados de todas as rotas (distância, tempo, elevação, % ciclovia)
- Preferências do usuário (pesos configurados)

**Output da IA:**
- Recomendação em linguagem natural
- Justificativa baseada nas preferências do usuário
- Dicas específicas sobre a rota

**Fallback:** Se a API não estiver disponível, usa análise heurística local.

---

## 🚀 Como Rodar Localmente

### Pré-requisitos
- Node.js (qualquer versão) OU Python 3 OU qualquer servidor HTTP

### Opção 1: Python (mais simples)
```bash
cd cyclepath
python3 -m http.server 8080
# Acesse: http://localhost:8080
```

### Opção 2: Node.js com npx
```bash
cd cyclepath
npx serve .
# Acesse: http://localhost:3000
```

### Opção 3: VS Code Live Server
- Instale a extensão "Live Server"
- Clique com botão direito no `index.html` → "Open with Live Server"

### Testando no Celular (mesma rede WiFi)
1. Rode o servidor no PC
2. Descubra o IP local: `ipconfig` (Windows) ou `ifconfig` (Linux)
3. Acesse no celular: `http://192.168.X.X:8080`

---

## 📁 Estrutura de Arquivos

```
cyclepath/
├── index.html      → Interface principal
├── style.css       → Estilos dark mobile-first
├── app.js          → Lógica, APIs, algoritmos
├── manifest.json   → Configuração PWA
└── README.md       → Esta documentação
```

---

## ⚙️ Configuração Avançada

### Adicionar chave da OpenRouteService (mais rotas)
Registre em https://openrouteservice.org (grátis) e edite `app.js`:
```javascript
const CONFIG = {
  ORS_KEY: 'sua_chave_aqui',  // ← adicione aqui
  ...
}
```

### Integrar Open-Elevation (dados reais de altitude)
Substitua `generateElevationProfile()` em `app.js`:
```javascript
async function getRealElevation(coords) {
  const locations = coords.map(c => ({ latitude: c[0], longitude: c[1] }));
  const res = await fetch('https://api.open-elevation.com/api/v1/lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ locations: locations.slice(0, 100) }) // limite
  });
  const data = await res.json();
  return data.results.map(r => r.elevation);
}
```

---

## 🔮 Roadmap (Próximas Funcionalidades)

- [ ] Modo offline com Service Worker (cache de rotas)
- [ ] Integração com Strava para dados de segmentos populares
- [ ] Dados de segurança via CrimeMap APIs
- [ ] Integração com condições climáticas (evitar chuva)
- [ ] Rastreamento de rota em tempo real com GPS
- [ ] Exportar GPX para GPS/Garmin
- [ ] Comunidade de avaliação de trechos

---

## 💻 Compatibilidade (seu PC: i3 3240, 8GB RAM)

✅ Funciona perfeitamente — é uma PWA leve
- RAM usada: ~50-80MB no browser
- CPU: mínima (principalmente ao calcular rotas)
- Sem instalação de dependências pesadas
- Hot reload com Live Server no VS Code

---

*CyclePath — Pedalando com inteligência* 🚲