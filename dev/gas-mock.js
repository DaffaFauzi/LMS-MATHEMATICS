/**
 * Harness tiruan layanan Google Apps Script (GAS) berbasis memori untuk uji lokal di Node.js.
 * Mendukung: SpreadsheetApp, CacheService, LockService, PropertiesService, Utilities,
 * DriveApp, HtmlService, Logger, Session, serta eksekusi bersama semua file src/*.gs.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

function createGasEnvironment(options = {}) {
  const srcDir = options.srcDir || path.join(__dirname, '..', 'src');

  // --- In-memory stores ---
  const spreadsheets = new Map();
  let activeSpreadsheetId = null;
  const scriptProperties = new Map();
  const cacheStore = new Map();
  const driveFolders = new Map();
  const driveFiles = new Map();
  const logs = [];

  // Root Drive folder mock
  const ROOT_FOLDER_ID = 'DRV-ROOT';

  function makeRange(sheetData, row, col, numRows, numCols) {
    return {
      getValues() {
        const out = [];
        for (let r = 0; r < numRows; r++) {
          const srcRow = sheetData.rows[row - 1 + r] || [];
          const rowOut = [];
          for (let c = 0; c < numCols; c++) {
            const val = srcRow[col - 1 + c];
            rowOut.push(val === undefined ? '' : val);
          }
          out.push(rowOut);
        }
        return out;
      },
      setValues(values) {
        for (let r = 0; r < numRows; r++) {
          const targetIdx = row - 1 + r;
          while (sheetData.rows.length <= targetIdx) {
            sheetData.rows.push([]);
          }
          const srcRow = values[r] || [];
          for (let c = 0; c < numCols; c++) {
            sheetData.rows[targetIdx][col - 1 + c] = srcRow[c] === undefined ? '' : srcRow[c];
          }
        }
        return this;
      },
      getValue() {
        const vals = this.getValues();
        return vals[0] ? vals[0][0] : '';
      },
      setValue(val) {
        return this.setValues([[val]]);
      },
      setFontWeight() {
        return this;
      },
      setBackground() {
        return this;
      },
      clearContent() {
        for (let r = 0; r < numRows; r++) {
          const targetIdx = row - 1 + r;
          if (sheetData.rows[targetIdx]) {
            for (let c = 0; c < numCols; c++) {
              sheetData.rows[targetIdx][col - 1 + c] = '';
            }
          }
        }
        return this;
      }
    };
  }

  function makeSheet(ssObj, sheetData) {
    return {
      getName() {
        return sheetData.name;
      },
      getLastRow() {
        for (let i = sheetData.rows.length - 1; i >= 0; i--) {
          if (sheetData.rows[i] && sheetData.rows[i].some(v => v !== '' && v !== null && v !== undefined)) {
            return i + 1;
          }
        }
        return 0;
      },
      getLastColumn() {
        let maxCol = 0;
        for (let i = 0; i < sheetData.rows.length; i++) {
          const row = sheetData.rows[i] || [];
          for (let c = row.length - 1; c >= 0; c--) {
            if (row[c] !== '' && row[c] !== null && row[c] !== undefined) {
              if (c + 1 > maxCol) maxCol = c + 1;
              break;
            }
          }
        }
        return maxCol;
      },
      getDataRange() {
        const lr = Math.max(1, this.getLastRow());
        const lc = Math.max(1, this.getLastColumn());
        return makeRange(sheetData, 1, 1, lr, lc);
      },
      getRange(row, col, numRows = 1, numCols = 1) {
        return makeRange(sheetData, row, col, numRows, numCols);
      },
      appendRow(rowArr) {
        sheetData.rows.push(rowArr.map(v => (v === undefined ? '' : v)));
        return this;
      },
      deleteRow(rowPosition) {
        if (rowPosition >= 1 && rowPosition <= sheetData.rows.length) {
          sheetData.rows.splice(rowPosition - 1, 1);
        }
        return this;
      },
      clear() {
        sheetData.rows = [];
        return this;
      },
      setFrozenRows(n) {
        sheetData.frozenRows = n;
        return this;
      },
      getParent() {
        return ssObj;
      }
    };
  }

  function makeSpreadsheet(id, name) {
    const data = {
      id,
      name,
      url: `https://docs.google.com/spreadsheets/d/${id}/edit`,
      sheets: new Map()
    };
    const ssObj = {
      getId() {
        return data.id;
      },
      getName() {
        return data.name;
      },
      getUrl() {
        return data.url;
      },
      getSheets() {
        return Array.from(data.sheets.values()).map(sd => makeSheet(ssObj, sd));
      },
      getSheetByName(sheetName) {
        const sd = data.sheets.get(sheetName);
        return sd ? makeSheet(ssObj, sd) : null;
      },
      insertSheet(sheetName) {
        if (data.sheets.has(sheetName)) {
          throw new Error(`Sheet "${sheetName}" already exists.`);
        }
        const sd = { name: sheetName, rows: [], frozenRows: 0 };
        data.sheets.set(sheetName, sd);
        return makeSheet(ssObj, sd);
      },
      deleteSheet(sheetObj) {
        data.sheets.delete(sheetObj.getName());
      }
    };
    spreadsheets.set(id, { data, ssObj });
    return ssObj;
  }

  const SpreadsheetApp = {
    getActiveSpreadsheet() {
      if (!activeSpreadsheetId) return null;
      const entry = spreadsheets.get(activeSpreadsheetId);
      return entry ? entry.ssObj : null;
    },
    setActiveSpreadsheet(ss) {
      activeSpreadsheetId = ss ? ss.getId() : null;
    },
    create(name) {
      const id = 'SS-' + crypto.randomUUID();
      const ss = makeSpreadsheet(id, name);
      ss.insertSheet('Sheet1');
      if (!activeSpreadsheetId) activeSpreadsheetId = id;
      return ss;
    },
    openById(id) {
      const entry = spreadsheets.get(id);
      if (!entry) throw new Error(`Spreadsheet not found: ${id}`);
      return entry.ssObj;
    }
  };

  // --- CacheService ---
  const scriptCache = {
    get(key) {
      const entry = cacheStore.get(key);
      if (!entry) return null;
      if (entry.exp && Date.now() > entry.exp) {
        cacheStore.delete(key);
        return null;
      }
      return entry.val;
    },
    put(key, val, expirationInSeconds = 600) {
      cacheStore.set(key, {
        val: String(val),
        exp: Date.now() + expirationInSeconds * 1000
      });
    },
    remove(key) {
      cacheStore.delete(key);
    },
    removeAll(keys) {
      (keys || []).forEach(k => cacheStore.delete(k));
    }
  };

  const CacheService = {
    getScriptCache() {
      return scriptCache;
    }
  };

  // --- LockService ---
  let lockHolder = false;
  let lockCount = 0;
  const LockService = {
    getScriptLock() {
      return {
        waitLock() {
          lockHolder = true;
          lockCount++;
        },
        tryLock() {
          if (lockHolder) return false;
          lockHolder = true;
          lockCount++;
          return true;
        },
        releaseLock() {
          lockHolder = false;
        },
        hasLock() {
          return lockHolder;
        }
      };
    },
    _getStats() {
      return { lockCount, lockHolder };
    }
  };

  // --- PropertiesService ---
  const PropertiesService = {
    getScriptProperties() {
      return {
        getProperty(k) {
          return scriptProperties.has(k) ? scriptProperties.get(k) : null;
        },
        setProperty(k, v) {
          scriptProperties.set(k, String(v));
        },
        deleteProperty(k) {
          scriptProperties.delete(k);
        },
        getProperties() {
          return Object.fromEntries(scriptProperties.entries());
        }
      };
    }
  };

  // --- Utilities ---
  const Utilities = {
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    Charset: { UTF_8: 'UTF_8' },
    getUuid() {
      return crypto.randomUUID();
    },
    computeDigest(algo, input) {
      const hash = crypto.createHash('sha256').update(String(input), 'utf8').digest();
      // Kembalikan signed byte array seperti GAS (-128..127)
      return Array.from(hash).map(b => (b > 127 ? b - 256 : b));
    },
    newBlob(data, contentType = 'application/octet-stream', name = 'file') {
      const buf = Buffer.isBuffer(data) ? data : (Array.isArray(data) ? Buffer.from(data) : Buffer.from(String(data)));
      return {
        getBytes: () => Array.from(buf),
        getContentType: () => contentType,
        getName: () => name,
        getDataAsString: () => buf.toString('utf8'),
        _bytes: buf,
        _size: buf.length
      };
    },
    base64Decode(str) {
      return Array.from(Buffer.from(String(str), 'base64'));
    },
    base64Encode(data) {
      const buf = Buffer.isBuffer(data) ? data : (Array.isArray(data) ? Buffer.from(data) : Buffer.from(String(data)));
      return buf.toString('base64');
    },
    formatDate(date, tz, fmt) {
      const d = date instanceof Date ? date : new Date(date);
      const offsetMs = 7 * 3600 * 1000; // Asia/Jakarta UTC+7
      const local = new Date(d.getTime() + offsetMs);
      const pad = n => String(n).padStart(2, '0');
      const yyyy = local.getUTCFullYear();
      const MM = pad(local.getUTCMonth() + 1);
      const dd = pad(local.getUTCDate());
      const HH = pad(local.getUTCHours());
      const mm = pad(local.getUTCMinutes());
      const ss = pad(local.getUTCSeconds());
      if (fmt === 'yyyy-MM-dd') return `${yyyy}-${MM}-${dd}`;
      return `${yyyy}-${MM}-${dd} ${HH}:${mm}:${ss}`;
    }
  };

  // --- DriveApp ---
  function makeFile(fileData) {
    return {
      getId: () => fileData.id,
      getName: () => fileData.name,
      getUrl: () => `https://drive.google.com/file/d/${fileData.id}/view`,
      getMimeType: () => fileData.mimeType,
      getSize: () => fileData.size,
      getBlob: () => ({
        getBytes: () => fileData.bytes || Buffer.from(''),
        getContentType: () => fileData.mimeType,
        getName: () => fileData.name
      }),
      setSharing() {
        return this;
      }
    };
  }

  function makeFolder(folderData) {
    return {
      getId: () => folderData.id,
      getName: () => folderData.name,
      getUrl: () => `https://drive.google.com/drive/folders/${folderData.id}`,
      getFoldersByName(name) {
        const matches = Array.from(driveFolders.values()).filter(
          f => f.parentId === folderData.id && f.name === name
        );
        let idx = 0;
        return {
          hasNext: () => idx < matches.length,
          next: () => makeFolder(matches[idx++])
        };
      },
      createFolder(name) {
        const id = 'FLD-' + crypto.randomUUID().slice(0, 8);
        const fd = { id, name, parentId: folderData.id };
        driveFolders.set(id, fd);
        return makeFolder(fd);
      },
      createFile(blob) {
        const id = 'FIL-' + crypto.randomUUID().slice(0, 8);
        const fd = {
          id,
          name: blob.getName ? blob.getName() : 'file',
          mimeType: blob.getContentType ? blob.getContentType() : 'application/octet-stream',
          size: blob._size || 0,
          bytes: blob._bytes || Buffer.from(''),
          parentId: folderData.id
        };
        driveFiles.set(id, fd);
        return makeFile(fd);
      }
    };
  }

  driveFolders.set(ROOT_FOLDER_ID, { id: ROOT_FOLDER_ID, name: 'My Drive', parentId: null });

  const DriveApp = {
    Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' },
    Permission: { VIEW: 'VIEW' },
    getRootFolder() {
      return makeFolder(driveFolders.get(ROOT_FOLDER_ID));
    },
    getFolderById(id) {
      const fd = driveFolders.get(id);
      if (!fd) throw new Error('Folder not found: ' + id);
      return makeFolder(fd);
    },
    createFolder(name) {
      return this.getRootFolder().createFolder(name);
    },
    getFoldersByName(name) {
      return this.getRootFolder().getFoldersByName(name);
    },
    getFileById(id) {
      const fd = driveFiles.get(id);
      if (!fd) throw new Error('File not found: ' + id);
      return makeFile(fd);
    }
  };

  // --- HtmlService ---
  function renderTemplateSource(filename, context) {
    const filePath = path.join(srcDir, filename.endsWith('.html') ? filename : `${filename}.html`);
    const raw = fs.readFileSync(filePath, 'utf8');
    // Evaluasi scriptlet GAS sederhana: <?!= ... ?>, <?= ... ?>, <? ... ?>
    let code = 'function __esc(v){return String(v==null?"":v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}\nlet __out = "";\n';
    const regex = /<\?(!?=)?([\s\S]*?)\?>/g;
    let lastIndex = 0;
    let match;
    while ((match = regex.exec(raw)) !== null) {
      const literal = raw.slice(lastIndex, match.index);
      if (literal) code += `__out += ${JSON.stringify(literal)};\n`;
      const mode = match[1];
      const expr = match[2].trim();
      const cleanExpr = expr.replace(/;+\s*$/, '');
      if (mode === '!=') {
        code += `__out += String(${cleanExpr});\n`;
      } else if (mode === '=') {
        code += `__out += __esc(${cleanExpr});\n`;
      } else {
        code += `${expr}\n`;
      }
      lastIndex = regex.lastIndex;
    }
    const tail = raw.slice(lastIndex);
    if (tail) code += `__out += ${JSON.stringify(tail)};\n`;
    code += 'return __out;';

    return new vm.Script(`(function(){\n${code}\n})()`).runInContext(context);
  }

  const HtmlService = {
    XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
    createTemplateFromFile(filename) {
      const tpl = {
        _title: 'MathSmart',
        evaluate() {
          const html = renderTemplateSource(filename, gasContext);
          return {
            _html: html,
            _title: tpl._title,
            setTitle(t) {
              this._title = t;
              return this;
            },
            setXFrameOptionsMode() {
              return this;
            },
            addMetaTag() {
              return this;
            },
            getContent() {
              return this._html;
            }
          };
        }
      };
      return tpl;
    },
    createHtmlOutputFromFile(filename) {
      const filePath = path.join(srcDir, filename.endsWith('.html') ? filename : `${filename}.html`);
      const html = fs.readFileSync(filePath, 'utf8');
      return {
        _html: html,
        getContent() {
          return this._html;
        }
      };
    }
  };

  const Logger = {
    log(...args) {
      logs.push(args.map(a => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
    }
  };

  const Session = {
    getActiveUser: () => ({ getEmail: () => 'demo-deployer@example.com' }),
    getEffectiveUser: () => ({ getEmail: () => 'demo-deployer@example.com' })
  };

  const gasContext = vm.createContext({
    SpreadsheetApp,
    CacheService,
    LockService,
    PropertiesService,
    Utilities,
    DriveApp,
    HtmlService,
    Logger,
    Session,
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    setTimeout,
    clearTimeout
  });

  // Muat semua file .gs di srcDir dalam urutan yang bersih
  function loadSources() {
    if (!fs.existsSync(srcDir)) return;
    const files = fs.readdirSync(srcDir).filter(f => f.endsWith('.gs')).sort();
    const priority = ['Db.gs', 'Auth.gs', 'SeedData.gs', 'Setup.gs', 'Ujian.gs', 'Admin.gs', 'Guru.gs', 'Siswa.gs', 'Code.gs'];
    const ordered = [
      ...priority.filter(f => files.includes(f)),
      ...files.filter(f => !priority.includes(f))
    ];
    for (const file of ordered) {
      const code = fs.readFileSync(path.join(srcDir, file), 'utf8');
      vm.runInContext(code, gasContext, { filename: file });
    }
  }

  loadSources();

  return {
    context: gasContext,
    call(fnName, ...args) {
      if (typeof gasContext[fnName] !== 'function') {
        throw new Error(`Fungsi server tidak ditemukan: ${fnName}`);
      }
      return gasContext[fnName](...args);
    },
    reload() {
      loadSources();
    },
    getLogs() {
      return logs.slice();
    },
    getLockStats() {
      return LockService._getStats();
    },
    getSpreadsheets() {
      return spreadsheets;
    }
  };
}

module.exports = { createGasEnvironment };
