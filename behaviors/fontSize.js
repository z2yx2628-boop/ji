const {
  getFontSize,
  fontClassOf,
} = require('../utils/fontSize')

module.exports = Behavior({
  data: {
    fontClass: 'font-normal',
    fontSize: 'normal',
  },

  lifetimes: {
    attached() {
      this.applyGlobalFontSize()
    },
  },

  pageLifetimes: {
    show() {
      this.applyGlobalFontSize()
    },
  },

  methods: {
    applyGlobalFontSize() {
      const fontSize = getFontSize()
      const fontClass = fontClassOf(fontSize)
      if (fontSize === this.data.fontSize && fontClass === this.data.fontClass) {
        return
      }
      this.setData({
        fontSize,
        fontClass,
      })
    },
  },
})
