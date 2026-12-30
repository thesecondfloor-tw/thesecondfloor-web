/**
 * 南方米造 秈稻碗粿（麻豆老店）— 媒體報導與得獎認證渲染與互動控制器
 * 純原生 JS：無障礙 Tablist（含鍵盤導覽）、YouTube Facade 懶加載、<details> 時期摺疊
 */
(() => {
  'use strict';

  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (typeof text === 'string') el.textContent = text;
    return el;
  }

  function createExternalLink(url, label, className) {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    if (className) a.className = className;
    a.textContent = label;
    return a;
  }

  function createPlayIconSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '26');
    svg.setAttribute('height', '26');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14Z');
    svg.appendChild(path);
    return svg;
  }

  function createChevronSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'media-era__chevron');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const polyline = document.createElementNS(ns, 'polyline');
    polyline.setAttribute('points', '6 9 12 15 18 9');
    svg.appendChild(polyline);
    return svg;
  }

  function mountYouTubeIframe(stage, video) {
    const iframe = document.createElement('iframe');
    iframe.className = 'media-video-iframe';
    iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.videoId)}?autoplay=1&rel=0`;
    iframe.title = `${video.program}：${video.title}`;
    iframe.setAttribute(
      'allow',
      'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'
    );
    iframe.setAttribute('allowfullscreen', '');
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    stage.textContent = '';
    stage.appendChild(iframe);
  }

  function renderVideos(container, videos) {
    const grid = createEl('div', 'media-videos-grid');

    videos.forEach((video) => {
      const card = createEl('article', 'media-video-card');
      const stage = createEl('div', 'media-video-stage');

      const facadeBtn = createEl('button', 'media-facade-btn');
      facadeBtn.type = 'button';
      facadeBtn.setAttribute('aria-label', `播放影片：${video.program} ${video.title}`);

      const thumb = document.createElement('img');
      thumb.className = 'media-facade-thumb';
      thumb.src = `https://i.ytimg.com/vi/${encodeURIComponent(video.videoId)}/hqdefault.jpg`;
      thumb.alt = `${video.program}「${video.title}」影片縮圖`;
      thumb.loading = 'lazy';
      thumb.decoding = 'async';
      thumb.width = 480;
      thumb.height = 360;

      const overlay = createEl('span', 'media-facade-overlay');
      overlay.setAttribute('aria-hidden', 'true');
      const playBadge = createEl('span', 'media-play-badge');
      playBadge.appendChild(createPlayIconSvg());
      overlay.appendChild(playBadge);

      facadeBtn.appendChild(thumb);
      facadeBtn.appendChild(overlay);
      facadeBtn.addEventListener('click', () => mountYouTubeIframe(stage, video));
      stage.appendChild(facadeBtn);

      const body = createEl('div', 'media-video-body');
      const program = createEl('span', 'media-video-program', video.program);
      const title = createEl('h3', 'media-video-title', video.title);
      const highlight = createEl('p', 'media-video-highlight', video.highlight);

      const links = createEl('div', 'media-video-links');
      links.appendChild(
        createExternalLink(
          `https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}`,
          '前往 YouTube 觀看 ↗',
          'media-external-link'
        )
      );
      if (video.backupUrl) {
        links.appendChild(
          createExternalLink(video.backupUrl, '備用連結 ↗', 'media-external-link media-external-link--muted')
        );
      }

      body.appendChild(program);
      body.appendChild(title);
      body.appendChild(highlight);
      body.appendChild(links);

      card.appendChild(stage);
      card.appendChild(body);
      grid.appendChild(card);
    });

    container.textContent = '';
    container.appendChild(grid);
  }

  function renderTimeline(container, eras) {
    const wrapper = createEl('div', 'media-timeline-groups');

    eras.forEach((era) => {
      const details = createEl('details', 'media-era');
      details.id = era.id;
      if (era.defaultOpen) details.open = true;

      const summary = createEl('summary', 'media-era__summary');
      const summaryLeft = createEl('span', 'media-era__title-wrap');
      summaryLeft.appendChild(createEl('span', 'media-era__title', era.label));
      summaryLeft.appendChild(createEl('span', 'media-era__count', `${era.items.length} 則紀錄`));
      summary.appendChild(summaryLeft);
      summary.appendChild(createChevronSvg());

      const list = createEl('ol', 'media-era__list');
      era.items.forEach((item) => {
        const li = createEl('li', 'media-entry');

        const meta = createEl('div', 'media-entry__meta');
        const timeEl = createEl('time', 'media-entry__date', item.date);
        const typeEl = createEl('span', 'media-entry__type', item.type);
        meta.appendChild(timeEl);
        meta.appendChild(typeEl);

        const content = createEl('div', 'media-entry__content');
        content.appendChild(createEl('strong', 'media-entry__outlet', item.outlet));
        content.appendChild(createEl('p', 'media-entry__summary', item.summary));

        const linksWrap = createEl('div', 'media-entry__links');
        if (Array.isArray(item.links) && item.links.length > 0) {
          item.links.forEach((link) => {
            linksWrap.appendChild(createExternalLink(link.url, `${link.label} ↗`, 'media-link-chip'));
          });
        }

        li.appendChild(meta);
        li.appendChild(content);
        if (linksWrap.childNodes.length > 0) {
          li.appendChild(linksWrap);
        }
        list.appendChild(li);
      });

      details.appendChild(summary);
      details.appendChild(list);
      wrapper.appendChild(details);
    });

    container.textContent = '';
    container.appendChild(wrapper);
  }

  function buildAwardCard(award, isFeatured) {
    const card = createEl('article', isFeatured ? 'award-card award-card--featured' : 'award-card');

    const head = createEl('div', 'award-card__head');
    head.appendChild(createEl('span', 'award-card__year', award.year));
    if (isFeatured) {
      const star = createEl('span', 'award-card__badge', '★ 重點認證');
      head.appendChild(star);
    }

    const title = createEl('h4', 'award-card__title', award.title);
    const issuer = createEl('p', 'award-card__issuer', award.issuer);

    card.appendChild(head);
    card.appendChild(title);
    card.appendChild(issuer);
    if (award.note) {
      card.appendChild(createEl('p', 'award-card__note', award.note));
    }
    return card;
  }

  function renderAwards(container, awards) {
    const wrapper = createEl('div', 'media-awards-groups');

    const featuredGroup = createEl('div', 'media-awards-group');
    const featuredHeader = createEl('div', 'media-awards-group__header');
    featuredHeader.appendChild(createEl('h3', 'media-awards-group__title', '重點認證與獎項（7 項）'));
    const featuredGrid = createEl('div', 'awards-grid awards-grid--featured');
    awards.featured.forEach((item) => featuredGrid.appendChild(buildAwardCard(item, true)));
    featuredGroup.appendChild(featuredHeader);
    featuredGroup.appendChild(featuredGrid);

    const secondaryGroup = createEl('div', 'media-awards-group');
    const secondaryHeader = createEl('div', 'media-awards-group__header');
    secondaryHeader.appendChild(createEl('h3', 'media-awards-group__title', '官方展售與肯定（4 項）'));
    const secondaryGrid = createEl('div', 'awards-grid awards-grid--secondary');
    awards.secondary.forEach((item) => secondaryGrid.appendChild(buildAwardCard(item, false)));
    secondaryGroup.appendChild(secondaryHeader);
    secondaryGroup.appendChild(secondaryGrid);

    wrapper.appendChild(featuredGroup);
    wrapper.appendChild(secondaryGroup);

    container.textContent = '';
    container.appendChild(wrapper);
  }

  function initTabs(tablist) {
    const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
    if (tabs.length === 0) return;

    const panels = tabs.map((tab) => {
      const panelId = tab.getAttribute('aria-controls');
      return panelId ? document.getElementById(panelId) : null;
    });

    function activateTab(targetIndex, shouldFocus) {
      tabs.forEach((tab, idx) => {
        const isActive = idx === targetIndex;
        tab.setAttribute('aria-selected', String(isActive));
        tab.tabIndex = isActive ? 0 : -1;
        tab.classList.toggle('is-active', isActive);
        const panel = panels[idx];
        if (panel) {
          panel.hidden = !isActive;
        }
      });
      if (shouldFocus && tabs[targetIndex]) {
        tabs[targetIndex].focus();
      }
    }

    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => activateTab(idx, false));
      tab.addEventListener('keydown', (event) => {
        const lastIdx = tabs.length - 1;
        let nextIdx = null;
        if (event.key === 'ArrowRight') {
          nextIdx = idx === lastIdx ? 0 : idx + 1;
        } else if (event.key === 'ArrowLeft') {
          nextIdx = idx === 0 ? lastIdx : idx - 1;
        } else if (event.key === 'Home') {
          nextIdx = 0;
        } else if (event.key === 'End') {
          nextIdx = lastIdx;
        } else if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          activateTab(idx, false);
          return;
        }

        if (nextIdx !== null) {
          event.preventDefault();
          activateTab(nextIdx, true);
        }
      });
    });

    activateTab(0, false);
  }

  document.addEventListener('DOMContentLoaded', () => {
    const data = window.MIRICECAKE_MEDIA_DATA;
    const videosPanel = document.getElementById('media-panel-videos');
    const timelinePanel = document.getElementById('media-panel-timeline');
    const awardsPanel = document.getElementById('media-panel-awards');
    const tablist = document.getElementById('media-awards-tablist');

    if (data) {
      if (videosPanel && Array.isArray(data.videos)) {
        renderVideos(videosPanel, data.videos);
      }
      if (timelinePanel && Array.isArray(data.eras)) {
        renderTimeline(timelinePanel, data.eras);
      }
      if (awardsPanel && data.awards) {
        renderAwards(awardsPanel, data.awards);
      }
    }

    if (tablist) {
      initTabs(tablist);
    }
  });
})();
