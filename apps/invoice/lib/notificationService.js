import { transformNotificationForDisplay } from '@webfudge/ui/utils/notificationDisplay'
import { formatRelativeTime } from '@webfudge/ui'
import { request } from './api'

/** Same /notifications feed the other apps read; a failure just shows an empty bell. */
const notificationService = {
  async getNotifications() {
    try {
      const r = await request('/notifications', { params: { 'pagination[pageSize]': 20, sort: 'createdAt:desc' } })
      return r?.data || []
    } catch {
      return []
    }
  },
  transformNotification: (item) => transformNotificationForDisplay(item, formatRelativeTime),
  async markAsRead(id) {
    await request(`/notifications/${id}`, { method: 'PUT', body: { isRead: true } }).catch(() => {})
  },
  async markAllAsRead() {},
}

export default notificationService
