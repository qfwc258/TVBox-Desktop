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
  default: () => stdin_default
});
module.exports = __toCommonJS(stdin_exports);
if (typeof Object.assign != "function") {
  Object.assign = function() {
    var target = arguments[0];
    for (var i = 1; i < arguments.length; i++) {
      var source = arguments[i];
      for (var key in source) {
        if (Object.prototype.hasOwnProperty.call(source, key)) {
          target[key] = source[key];
        }
      }
    }
    return target;
  };
}
function getMubans() {
  var mubanDict2 = {
    // 模板字典
    mxpro: {
      title: "",
      host: "",
      // homeUrl:'/',
      url: "/vodshow/fyclass--------fypage---.html",
      searchUrl: "/vodsearch/**----------fypage---.html",
      searchable: 2,
      //是否启用全局搜索,
      quickSearch: 0,
      //是否启用快速搜索,
      filterable: 0,
      //是否启用分类筛选,
      headers: {
        //网站的请求头,完整支持所有的,常带ua和cookies
        "User-Agent": "MOBILE_UA"
        // "Cookie": "searchneed=ok"
      },
      class_parse: ".navbar-items li:gt(2):lt(8);a&&Text;a&&href;/(\\d+).html",
      play_parse: true,
      lazy: "",
      limit: 6,
      \u63A8\u8350: ".tab-list.active;a.module-poster-item.module-item;.module-poster-item-title&&Text;.lazyload&&data-original;.module-item-note&&Text;a&&href",
      double: true,
      // 推荐内容是否双层定位
      \u4E00\u7EA7: "body a.module-poster-item.module-item;a&&title;.lazyload&&data-original;.module-item-note&&Text;a&&href",
      \u4E8C\u7EA7: {
        "title": "h1&&Text;.module-info-tag&&Text",
        "img": ".lazyload&&data-original",
        "desc": ".module-info-item:eq(1)&&Text;.module-info-item:eq(2)&&Text;.module-info-item:eq(3)&&Text",
        "content": ".module-info-introduction&&Text",
        "tabs": ".module-tab-item",
        "lists": ".module-play-list:eq(#id) a"
      },
      \u641C\u7D22: "body .module-item;.module-card-item-title&&Text;.lazyload&&data-original;.module-item-note&&Text;a&&href;.module-info-item-content&&Text"
    },
    mxone5: {
      title: "",
      host: "",
      url: "/show/fyclass--------fypage---.html",
      searchUrl: "/search/**----------fypage---.html",
      searchable: 2,
      //是否启用全局搜索,
      quickSearch: 0,
      //是否启用快速搜索,
      filterable: 0,
      //是否启用分类筛选,
      class_parse: ".nav-menu-items&&li;a&&Text;a&&href;.*/(.*?).html",
      play_parse: true,
      lazy: "",
      limit: 6,
      \u63A8\u8350: ".module-list;.module-items&&.module-item;a&&title;img&&data-src;.module-item-text&&Text;a&&href",
      double: true,
      // 推荐内容是否双层定位
      \u4E00\u7EA7: ".module-items .module-item;a&&title;img&&data-src;.module-item-text&&Text;a&&href",
      \u4E8C\u7EA7: {
        "title": "h1&&Text;.tag-link&&Text",
        "img": ".module-item-pic&&img&&data-src",
        "desc": ".video-info-items:eq(0)&&Text;.video-info-items:eq(1)&&Text;.video-info-items:eq(2)&&Text;.video-info-items:eq(3)&&Text",
        "content": ".vod_content&&Text",
        "tabs": ".module-tab-item",
        "lists": ".module-player-list:eq(#id)&&.scroll-content&&a"
      },
      \u641C\u7D22: ".module-items .module-search-item;a&&title;img&&data-src;.video-serial&&Text;a&&href"
    },
    \u9996\u56FE: {
      title: "",
      host: "",
      url: "/vodshow/fyclass--------fypage---/",
      searchUrl: "/vodsearch/**----------fypage---.html",
      searchable: 2,
      //是否启用全局搜索,
      quickSearch: 0,
      //是否启用快速搜索,
      filterable: 0,
      //是否启用分类筛选,
      headers: {
        //网站的请求头,完整支持所有的,常带ua和cookies
        "User-Agent": "MOBILE_UA"
        // "Cookie": "searchneed=ok"
      },
      class_parse: ".myui-header__menu li.hidden-sm:gt(0):lt(5);a&&Text;a&&href;/(\\d+).html",
      play_parse: true,
      lazy: "",
      limit: 6,
      \u63A8\u8350: "ul.myui-vodlist.clearfix;li;a&&title;a&&data-original;.pic-text&&Text;a&&href",
      double: true,
      // 推荐内容是否双层定位
      \u4E00\u7EA7: ".myui-vodlist li;a&&title;a&&data-original;.pic-text&&Text;a&&href",
      \u4E8C\u7EA7: {
        "title": ".myui-content__detail .title&&Text;.myui-content__detail p:eq(-2)&&Text",
        "img": ".myui-content__thumb .lazyload&&data-original",
        "desc": ".myui-content__detail p:eq(0)&&Text;.myui-content__detail p:eq(1)&&Text;.myui-content__detail p:eq(2)&&Text",
        "content": ".content&&Text",
        "tabs": ".nav-tabs:eq(0) li",
        "lists": ".myui-content__list:eq(#id) li"
      },
      \u641C\u7D22: "#searchList li;a&&title;.lazyload&&data-original;.text-muted&&Text;a&&href;.text-muted:eq(-1)&&Text"
    },
    \u9996\u56FE2: {
      title: "",
      host: "",
      url: "/list/fyclass-fypage.html",
      searchUrl: "/vodsearch/**----------fypage---.html",
      searchable: 2,
      //是否启用全局搜索,
      quickSearch: 0,
      //是否启用快速搜索,
      filterable: 0,
      //是否启用分类筛选,
      headers: {
        "User-Agent": "UC_UA"
        // "Cookie": ""
      },
      // class_parse:'.stui-header__menu li:gt(0):lt(7);a&&Text;a&&href;/(\\d+).html',
      class_parse: ".stui-header__menu li:gt(0):lt(7);a&&Text;a&&href;.*/(.*?).html",
      play_parse: true,
      lazy: "",
      limit: 6,
      \u63A8\u8350: "ul.stui-vodlist.clearfix;li;a&&title;.lazyload&&data-original;.pic-text&&Text;a&&href",
      double: true,
      // 推荐内容是否双层定位
      \u4E00\u7EA7: ".stui-vodlist li;a&&title;a&&data-original;.pic-text&&Text;a&&href",
      \u4E8C\u7EA7: {
        "title": ".stui-content__detail .title&&Text;.stui-content__detail p:eq(-2)&&Text",
        "img": ".stui-content__thumb .lazyload&&data-original",
        "desc": ".stui-content__detail p:eq(0)&&Text;.stui-content__detail p:eq(1)&&Text;.stui-content__detail p:eq(2)&&Text",
        "content": ".detail&&Text",
        "tabs": ".stui-vodlist__head h3",
        "lists": ".stui-content__playlist:eq(#id) li"
      },
      \u641C\u7D22: "ul.stui-vodlist__media:eq(0) li,ul.stui-vodlist:eq(0) li,#searchList li;a&&title;.lazyload&&data-original;.text-muted&&Text;a&&href;.text-muted:eq(-1)&&Text",
      \u641C\u7D221: "ul.stui-vodlist&&li;a&&title;.lazyload&&data-original;.text-muted&&Text;a&&href;.text-muted:eq(-1)&&Text",
      \u641C\u7D222: "ul.stui-vodlist__media&&li;a&&title;.lazyload&&data-original;.text-muted&&Text;a&&href;.text-muted:eq(-1)&&Text"
    },
    \u9ED8\u8BA4: {
      title: "",
      host: "",
      url: "/vodshow/fyclass--------fypage---.html",
      searchUrl: "/vodsearch/-------------.html?wd=**",
      searchable: 2,
      //是否启用全局搜索,
      quickSearch: 0,
      //是否启用快速搜索,
      filterable: 0,
      //是否启用分类筛选,
      headers: {
        "User-Agent": "MOBILE_UA"
      },
      play_parse: true,
      lazy: "",
      limit: 6,
      double: true
      // 推荐内容是否双层定位
    },
    vfed: {
      title: "",
      host: "",
      url: "/index.php/vod/show/id/fyclass/page/fypage.html",
      searchUrl: "/index.php/vod/search/page/fypage/wd/**.html",
      searchable: 2,
      //是否启用全局搜索,
      quickSearch: 0,
      //是否启用快速搜索,
      filterable: 0,
      //是否启用分类筛选,
      headers: {
        "User-Agent": "UC_UA"
      },
      // class_parse:'.fed-pops-navbar&&ul.fed-part-rows&&a.fed-part-eone:gt(0):lt(5);a&&Text;a&&href;.*/(.*?).html',
      class_parse: ".fed-pops-navbar&&ul.fed-part-rows&&a;a&&Text;a&&href;.*/(.*?).html",
      play_parse: true,
      lazy: "",
      limit: 6,
      \u63A8\u8350: "ul.fed-list-info.fed-part-rows;li;a.fed-list-title&&Text;a&&data-original;.fed-list-remarks&&Text;a&&href",
      double: true,
      // 推荐内容是否双层定位
      \u4E00\u7EA7: ".fed-list-info&&li;a.fed-list-title&&Text;a&&data-original;.fed-list-remarks&&Text;a&&href",
      \u4E8C\u7EA7: {
        "title": "h1.fed-part-eone&&Text;.fed-deta-content&&.fed-part-rows&&li&&Text",
        "img": ".fed-list-info&&a&&data-original",
        "desc": ".fed-deta-content&&.fed-part-rows&&li:eq(1)&&Text;.fed-deta-content&&.fed-part-rows&&li:eq(2)&&Text;.fed-deta-content&&.fed-part-rows&&li:eq(3)&&Text",
        "content": ".fed-part-esan&&Text",
        "tabs": ".fed-drop-boxs&&.fed-part-rows&&li",
        "lists": ".fed-play-item:eq(#id)&&ul:eq(1)&&li"
      },
      \u641C\u7D22: ".fed-deta-info;h1&&Text;.lazyload&&data-original;.fed-list-remarks&&Text;a&&href;.fed-deta-content&&Text"
    },
    \u6D77\u87BA3: {
      title: "",
      host: "",
      searchUrl: "/v_search/**----------fypage---.html",
      url: "/vod_____show/fyclass--------fypage---.html",
      headers: {
        "User-Agent": "MOBILE_UA"
      },
      timeout: 5e3,
      class_parse: "body&&.hl-nav li:gt(0);a&&Text;a&&href;.*/(.*?).html",
      cate_exclude: "\u660E\u661F|\u4E13\u9898|\u6700\u65B0|\u6392\u884C",
      limit: 40,
      play_parse: true,
      lazy: "",
      \u63A8\u8350: ".hl-vod-list;li;a&&title;a&&data-original;.remarks&&Text;a&&href",
      double: true,
      \u4E00\u7EA7: ".hl-vod-list&&.hl-list-item;a&&title;a&&data-original;.remarks&&Text;a&&href",
      \u4E8C\u7EA7: {
        "title": ".hl-infos-title&&Text;.hl-text-conch&&Text",
        "img": ".hl-lazy&&data-original",
        "desc": ".hl-infos-content&&.hl-text-conch&&Text",
        "content": ".hl-content-text&&Text",
        "tabs": ".hl-tabs&&a",
        "lists": ".hl-plays-list:eq(#id)&&li"
      },
      \u641C\u7D22: ".hl-list-item;a&&title;a&&data-original;.remarks&&Text;a&&href",
      searchable: 2,
      //是否启用全局搜索,
      quickSearch: 0,
      //是否启用快速搜索,
      filterable: 0
      //是否启用分类筛选,
    },
    \u6D77\u87BA2: {
      title: "",
      host: "",
      searchUrl: "/index.php/vod/search/page/fypage/wd/**/",
      url: "/index.php/vod/show/id/fyclass/page/fypage/",
      headers: {
        "User-Agent": "MOBILE_UA"
      },
      timeout: 5e3,
      class_parse: "#nav-bar li;a&&Text;a&&href;id/(.*?)/",
      limit: 40,
      play_parse: true,
      lazy: "",
      \u63A8\u8350: ".list-a.size;li;a&&title;.lazy&&data-original;.bt&&Text;a&&href",
      double: true,
      \u4E00\u7EA7: ".list-a&&li;a&&title;.lazy&&data-original;.list-remarks&&Text;a&&href",
      \u4E8C\u7EA7: {
        "title": "h2&&Text;.deployment&&Text",
        "img": ".lazy&&data-original",
        "desc": ".deployment&&Text",
        "content": ".ec-show&&Text",
        "tabs": "#tag&&a",
        "lists": ".play_list_box:eq(#id)&&li"
      },
      \u641C\u7D22: ".search-list;a&&title;.lazy&&data-original;.deployment&&Text;a&&href",
      searchable: 2,
      //是否启用全局搜索,
      quickSearch: 0,
      //是否启用快速搜索,
      filterable: 0
      //是否启用分类筛选,
    },
    \u77ED\u89C6: {
      title: "",
      host: "",
      // homeUrl:'/',
      url: "/channel/fyclass-fypage.html",
      searchUrl: "/search.html?wd=**",
      searchable: 2,
      //是否启用全局搜索,
      quickSearch: 0,
      //是否启用快速搜索,
      filterable: 0,
      //是否启用分类筛选,
      headers: {
        //网站的请求头,完整支持所有的,常带ua和cookies
        "User-Agent": "MOBILE_UA"
        // "Cookie": "searchneed=ok"
      },
      class_parse: ".menu_bottom ul li;a&&Text;a&&href;.*/(.*?).html",
      cate_exclude: "\u89E3\u6790|\u52A8\u6001",
      play_parse: true,
      lazy: "",
      limit: 6,
      \u63A8\u8350: ".indexShowBox;ul&&li;a&&title;img&&data-src;.s1&&Text;a&&href",
      double: true,
      // 推荐内容是否双层定位
      \u4E00\u7EA7: ".pic-list&&li;a&&title;img&&data-src;.s1&&Text;a&&href",
      \u4E8C\u7EA7: {
        "title": "h1&&Text;.content-rt&&p:eq(0)&&Text",
        "img": ".img&&img&&data-src",
        "desc": ".content-rt&&p:eq(1)&&Text;.content-rt&&p:eq(2)&&Text;.content-rt&&p:eq(3)&&Text;.content-rt&&p:eq(4)&&Text;.content-rt&&p:eq(5)&&Text",
        "content": ".zkjj_a&&Text",
        "tabs": ".py-tabs&&option",
        "lists": ".player:eq(#id) li"
      },
      \u641C\u7D22: ".sr_lists&&ul&&li;h3&&Text;img&&data-src;.int&&p:eq(0)&&Text;a&&href"
    },
    \u77ED\u89C62: {
      title: "",
      host: "",
      class_name: "\u7535\u5F71&\u7535\u89C6\u5267&\u7EFC\u827A&\u52A8\u6F2B",
      class_url: "1&2&3&4",
      searchUrl: "/index.php/ajax/suggest?mid=1&wd=**&limit=50",
      searchable: 2,
      quickSearch: 0,
      headers: { "User-Agent": "MOBILE_UA" },
      url: "/index.php/api/vod#type=fyclass&page=fypage",
      filterable: 0,
      //是否启用分类筛选,
      filter_url: "",
      filter: {},
      filter_def: {},
      detailUrl: "/index.php/vod/detail/id/fyid.html",
      play_parse: true,
      lazy: "",
      limit: 6,
      \u63A8\u8350: ".list-vod.flex .public-list-box;a&&title;.lazy&&data-original;.public-list-prb&&Text;a&&href",
      \u4E00\u7EA7: 'js:let body=input.split("#")[1];let t=Math.round(new Date/1e3).toString();let key=md5("DS"+t+"DCC147D11943AF75");let url=input.split("#")[0];body=body+"&time="+t+"&key="+key;print(body);fetch_params.body=body;let html=post(url,fetch_params);let data=JSON.parse(html);VODS=data.list.map(function(it){it.vod_pic=urljoin2(input.split("/i")[0],it.vod_pic);return it});',
      \u4E8C\u7EA7: {
        "title": ".slide-info-title&&Text;.slide-info:eq(3)--strong&&Text",
        "img": ".detail-pic&&data-original",
        "desc": ".fraction&&Text;.slide-info-remarks:eq(1)&&Text;.slide-info-remarks:eq(2)&&Text;.slide-info:eq(2)--strong&&Text;.slide-info:eq(1)--strong&&Text",
        "content": "#height_limit&&Text",
        "tabs": ".anthology.wow.fadeInUp.animated&&.swiper-wrapper&&a",
        "tab_text": ".swiper-slide&&Text",
        "lists": ".anthology-list-box:eq(#id) li"
      },
      \u641C\u7D22: "json:list;name;pic;;id"
    }
  };
  return JSON.parse(JSON.stringify(mubanDict2));
}
var mubanDict = getMubans();
var muban = getMubans();
var stdin_default = { muban, getMubans };
