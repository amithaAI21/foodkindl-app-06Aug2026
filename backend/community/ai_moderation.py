
"""
FoodKindl moderation compatibility module.

Automated moderation has been permanently disabled.
Posts are published immediately.
"""


def moderate_post(post, retry_temporary=False):
    return True


def moderate_repost(message):
    return True


def approve_manually(post_id):
    return True
