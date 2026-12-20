var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var stdin_exports = {};
__export(stdin_exports, {
  compareTwoStrings: () => compareTwoStrings,
  findBestLCS: () => findBestLCS,
  findBestMatch: () => findBestMatch
});
module.exports = __toCommonJS(stdin_exports);
function compareTwoStrings(first, second) {
  if ((first = first.replace(/\s+/g, "")) === (second = second.replace(/\s+/g, ""))) return 1;
  if (first.length < 2 || second.length < 2) return 0;
  var firstBigrams = /* @__PURE__ */ new Map();
  for (let i = 0; i < first.length - 1; i++) {
    var bigram = first.substring(i, i + 2), count = firstBigrams.has(bigram) ? firstBigrams.get(bigram) + 1 : 1;
    firstBigrams.set(bigram, count);
  }
  let intersectionSize = 0;
  for (let i = 0; i < second.length - 1; i++) {
    const bigram2 = second.substring(i, i + 2), count2 = firstBigrams.has(bigram2) ? firstBigrams.get(bigram2) : 0;
    0 < count2 && (firstBigrams.set(bigram2, count2 - 1), intersectionSize++);
  }
  return 2 * intersectionSize / (first.length + second.length - 2);
}
function findBestMatch(mainString, targetStrings) {
  var ratings = [];
  let bestMatchIndex = 0;
  for (let i = 0; i < targetStrings.length; i++) {
    var currentTargetString = targetStrings[i], currentRating = compareTwoStrings(mainString, currentTargetString);
    ratings.push({ target: currentTargetString, rating: currentRating }), currentRating > ratings[bestMatchIndex].rating && (bestMatchIndex = i);
  }
  return { ratings, bestMatch: ratings[bestMatchIndex], bestMatchIndex };
}
function lcs(str1, str2) {
  if (!str1 || !str2) return { length: 0, sequence: "", offset: 0 };
  for (var sequence = "", str1Length = str1.length, str2Length = str2.length, num = new Array(str1Length), maxlen = 0, lastSubsBegin = 0, i = 0; i < str1Length; i++) {
    for (var subArray = new Array(str2Length), j = 0; j < str2Length; j++) subArray[j] = 0;
    num[i] = subArray;
  }
  for (var thisSubsBegin = null, i = 0; i < str1Length; i++) for (j = 0; j < str2Length; j++) str1[i] !== str2[j] ? num[i][j] = 0 : (num[i][j] = 0 === i || 0 === j ? 1 : 1 + num[i - 1][j - 1], num[i][j] > maxlen && (maxlen = num[i][j], lastSubsBegin === (thisSubsBegin = i - num[i][j] + 1) ? sequence += str1[i] : (lastSubsBegin = thisSubsBegin, sequence = "", sequence += str1.substr(lastSubsBegin, i + 1 - lastSubsBegin))));
  return { length: maxlen, sequence, offset: thisSubsBegin };
}
function findBestLCS(mainString, targetStrings) {
  var results = [];
  let bestMatchIndex = 0;
  for (let i = 0; i < targetStrings.length; i++) {
    var currentTargetString = targetStrings[i], currentLCS = lcs(mainString, currentTargetString);
    results.push({ target: currentTargetString, lcs: currentLCS }), currentLCS.length > results[bestMatchIndex].lcs.length && (bestMatchIndex = i);
  }
  return { allLCS: results, bestMatch: results[bestMatchIndex], bestMatchIndex };
}
